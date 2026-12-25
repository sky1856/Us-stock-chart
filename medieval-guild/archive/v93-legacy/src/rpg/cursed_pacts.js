// 저주 계약 모듈 (MUSE, 블록23) — 순수 함수만. DOM·난수 직접 호출 금지.
// 계약은 강한 이득(boon)과 대가(curse)를 한 쌍으로 묶는다. 동시 활성화는 최대 2개.
// 순스탯은 STAT_FLOORS 하한으로 클램프해 음수 공격력·0 이하 최대체력이 나오지 않게 한다.
// 장착/해제로 최대체력이 바뀌면 현재체력은 비율을 유지해 보정한다(닷 리뷰 반영).
// 물약금지 계약(noPotions)은 표시만이 아니라 usePotion 회복 자체를 막는다.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const round3 = (v) => Math.round(v * 1000) / 1000;

export const MAX_ACTIVE_PACTS = 2;

// 순스탯 하한: 공격력·최대체력·속도는 최소 1, 나머지는 0 밑으로 내려가지 않는다.
export const STAT_FLOORS = Object.freeze({
  atk: 1, def: 0, maxHp: 1, speed: 1, critChance: 0, silverPct: 0, dropPct: 0,
});
export const PACT_STATS = Object.freeze(Object.keys(STAT_FLOORS));

const P = (id, name, boon, curse, flags = {}) => Object.freeze({
  id, name,
  boon: Object.freeze({ ...boon }),
  curse: Object.freeze({ ...curse }),
  flags: Object.freeze({ ...flags }),
});

export const PACTS = Object.freeze([
  P('blood_oath', '피의 맹세', { atk: 12 }, { maxHp: -40 }),
  P('glass_crown', '유리 왕관', { critChance: 0.15 }, { def: -6 }),
  P('iron_shackle', '쇠사슬의 무게', { def: 10 }, { speed: -4 }),
  P('grave_wind', '무덤 바람', { speed: 5, critChance: 0.05 }, { def: -4 }),
  P('greedy_idol', '탐욕의 우상', { silverPct: 0.3 }, { atk: -4 }),
  P('fortune_worm', '행운의 벌레', { dropPct: 0.2 }, { silverPct: -0.15 }),
  P('berserk_heart', '광전사의 심장', { atk: 18 }, { def: -5 }, { noPotions: true }),
  P('vampire_veil', '흡혈귀의 장막', { maxHp: 80 }, { atk: -6 }),
  P('shadow_pact', '그림자 계약', { speed: 3, critChance: 0.08 }, { maxHp: -30 }),
  P('titan_burden', '거인의 짐', { maxHp: 120, def: 4 }, { speed: -3, critChance: -0.05 }),
]);

const BY = new Map(PACTS.map((p) => [p.id, p]));
export const getPact = (id) => BY.get(id) || null;

// 데이터 무결성: 10종, id 중복 없음, 모든 계약에 이득과 대가가 있고 스탯 키가 유효하다.
export function validatePactData() {
  const errors = [];
  if (PACTS.length !== 10) errors.push(`pacts:${PACTS.length}`);
  if (new Set(PACTS.map((p) => p.id)).size !== PACTS.length) errors.push('duplicate_id');
  for (const p of PACTS) {
    const boonKeys = Object.keys(p.boon);
    const curseKeys = Object.keys(p.curse);
    if (!boonKeys.length) errors.push(`no_boon:${p.id}`);
    if (!curseKeys.length) errors.push(`no_curse:${p.id}`);
    for (const k of [...boonKeys, ...curseKeys]) {
      if (!PACT_STATS.includes(k)) errors.push(`bad_stat:${p.id}:${k}`);
    }
    if (!boonKeys.some((k) => p.boon[k] > 0)) errors.push(`boon_not_positive:${p.id}`);
    if (!curseKeys.some((k) => p.curse[k] < 0)) errors.push(`curse_not_negative:${p.id}`);
  }
  return errors;
}

// 활성 목록 정규화: 미지 id 제거, 중복 제거, 최대 2개로 절단(순서 유지).
// 배열이 아닌 오염 입력(문자열·null·숫자·객체 등)은 빈 목록으로 취급한다(TypeError 금지).
export function sanitizeActiveIds(activeIds = []) {
  const out = [];
  if (!Array.isArray(activeIds)) return out;
  for (const id of activeIds) {
    if (getPact(id) && !out.includes(id) && out.length < MAX_ACTIVE_PACTS) out.push(id);
  }
  return out;
}

export function createPactState(activeIds = []) {
  return { activeIds: sanitizeActiveIds(activeIds) };
}

// 활성화: 초과(3번째)·미지·이미 활성이면 실패하고 상태는 그대로 돌려준다(불변).
export function activatePact(state, pactId) {
  const activeIds = sanitizeActiveIds(state && state.activeIds);
  if (!getPact(pactId)) return { ok: false, reason: 'unknown_pact', state: { activeIds } };
  if (activeIds.includes(pactId)) return { ok: false, reason: 'already_active', state: { activeIds } };
  if (activeIds.length >= MAX_ACTIVE_PACTS) return { ok: false, reason: 'pact_limit', state: { activeIds } };
  return { ok: true, state: { activeIds: [...activeIds, pactId] } };
}

// 해제: 미지·비활성 계약 해제는 실패하고 상태는 그대로 돌려준다(불변).
export function deactivatePact(state, pactId) {
  const activeIds = sanitizeActiveIds(state && state.activeIds);
  if (!getPact(pactId)) return { ok: false, reason: 'unknown_pact', state: { activeIds } };
  if (!activeIds.includes(pactId)) return { ok: false, reason: 'not_active', state: { activeIds } };
  return { ok: true, state: { activeIds: activeIds.filter((id) => id !== pactId) } };
}

// 활성 계약들의 순수정치 합산 + 플래그. 미지·중복·초과분은 정규화 단계에서 걸러진다.
export function pactModifiers(activeIds = []) {
  const mods = {};
  for (const k of PACT_STATS) mods[k] = 0;
  let noPotions = false;
  for (const id of sanitizeActiveIds(activeIds)) {
    const pact = getPact(id);
    for (const src of [pact.boon, pact.curse]) {
      for (const [k, v] of Object.entries(src)) mods[k] = round3(mods[k] + v);
    }
    if (pact.flags.noPotions) noPotions = true;
  }
  return { ...mods, noPotions };
}

// 기본 스탯에 계약을 적용한 실효 스탯. 모든 스탯은 하한 클램프를 거친다.
export function applyPacts(baseStats = {}, activeIds = []) {
  const mods = pactModifiers(activeIds);
  const out = {};
  for (const k of PACT_STATS) {
    const base = num(baseStats && baseStats[k], STAT_FLOORS[k]);
    out[k] = Math.max(STAT_FLOORS[k], round3(base + mods[k]));
  }
  out.noPotions = mods.noPotions;
  return out;
}

export const canUsePotion = (activeIds = []) => !pactModifiers(activeIds).noPotions;

// 최대체력 변경 시 현재체력 보정(닷 리뷰): 비율 유지, 새 최대치를 넘지 않는다.
// 사망 상태(hp<=0)는 계약 변경으로 부활하지 않고, 살아 있으면 최소 1은 남는다.
export function adjustCurrentHp(currentHp, oldMaxHp, newMaxHp) {
  const hp = num(currentHp, 0);
  const oldMax = Math.max(STAT_FLOORS.maxHp, num(oldMaxHp, STAT_FLOORS.maxHp));
  const newMax = Math.max(STAT_FLOORS.maxHp, num(newMaxHp, STAT_FLOORS.maxHp));
  if (hp <= 0) return 0;
  const ratio = clamp(hp, 0, oldMax) / oldMax;
  return clamp(Math.floor(ratio * newMax), 1, newMax);
}

// 계약 구성을 한 번에 교체한다. hero: { hp, baseStats, activeIds }.
// 검증(미지·중복·2개 초과) 실패 시 hero를 건드리지 않고 이유를 돌려준다.
// 성공 시 실효 스탯과 비율 보정된 현재체력을 함께 돌려준다.
export function setActivePacts(hero = {}, nextActiveIds = []) {
  const baseStats = (hero && hero.baseStats) || {};
  const prevIds = sanitizeActiveIds(hero && hero.activeIds);
  const prevStats = applyPacts(baseStats, prevIds);
  const unchanged = {
    ok: false, hp: num(hero && hero.hp, 0), activeIds: prevIds, stats: prevStats,
  };
  // 배열이 아닌 오염 입력(문자열·null·숫자·객체 등)은 무변경 거부한다(닷 반례).
  // 생략(undefined)만 기본값 빈 배열로 본다.
  if (!Array.isArray(nextActiveIds)) return { ...unchanged, reason: 'invalid_pacts' };
  const next = nextActiveIds;
  if (next.some((id) => !getPact(id))) return { ...unchanged, reason: 'unknown_pact' };
  if (new Set(next).size !== next.length) return { ...unchanged, reason: 'duplicate_pact' };
  if (next.length > MAX_ACTIVE_PACTS) return { ...unchanged, reason: 'pact_limit' };
  const stats = applyPacts(baseStats, next);
  const hp = adjustCurrentHp(hero && hero.hp, prevStats.maxHp, stats.maxHp);
  return { ok: true, hp, activeIds: [...next], stats };
}

// 물약 사용(닷 리뷰): 물약금지 계약이 활성이면 회복 자체가 막힌다.
// hero: { hp, baseStats, activeIds }. 사망·만피에서는 소모 없이 실패로 돌려준다.
export function usePotion(hero = {}, healAmount = 0) {
  const activeIds = sanitizeActiveIds(hero && hero.activeIds);
  const stats = applyPacts((hero && hero.baseStats) || {}, activeIds);
  const hp = num(hero && hero.hp, 0);
  if (!canUsePotion(activeIds)) return { ok: false, reason: 'potion_forbidden', hp, healed: 0, stats };
  if (hp <= 0) return { ok: false, reason: 'dead', hp: 0, healed: 0, stats };
  if (hp >= stats.maxHp) return { ok: false, reason: 'full_hp', hp: stats.maxHp, healed: 0, stats };
  const healed = clamp(Math.floor(num(healAmount, 0)), 0, stats.maxHp - hp);
  return { ok: healed > 0, reason: healed > 0 ? undefined : 'no_heal', hp: hp + healed, healed, stats };
}

// RNG 양쪽 호환: 함수 rng() 또는 엔진 객체 { next() } 모두 받는다.
export function drawRng(rng) {
  const v = typeof rng === 'function' ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return Number.isFinite(v) ? clamp(v, 0, 0.999999) : null;
}

// 계약 제안 추첨: 이미 활성인 계약은 제외하고 중복 없이 count개를 뽑는다.
// 유효한 rng가 없으면 빈 배열(임의로 0으로 취급해 앞쪽 계약만 뽑히지 않게 한다).
export function randomPactOffer(rng, activeIds = [], count = 3) {
  const active = new Set(sanitizeActiveIds(activeIds));
  const pool = PACTS.filter((p) => !active.has(p.id)).map((p) => p.id);
  const want = clamp(Math.floor(num(count, 3)), 0, pool.length);
  const out = [];
  while (out.length < want) {
    const roll = drawRng(rng);
    if (roll === null) return [];
    out.push(pool.splice(Math.floor(roll * pool.length), 1)[0]);
  }
  return out;
}
