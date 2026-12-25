// 《잿빛 길드: 심연의 상인》 — 정예 어픽스·종족·도감 순수 데이터 모듈 (MUSE, 블록10)
// 규칙: DOM 접근 없음, 전역 난수 없음(난수는 인자 rng만), 상태 저장 없음(입력 -> 반환, 입력 불변).
// 본체 조립 시 초코가 state 연결을 맡는다. 수치는 테스트 가설이며
// 닷 밸런스 기준표 확정 시 이 파일 안에서만 조정한다.

export const MAX_ELITE_AFFIXES = 4; // 정예 1개체 어픽스 총 개수(중복 스택 포함) 상한
export const TRIGGER_CHANCE_CAP = 0.9; // 발동 확률 상한(스택으로 올려도 초과 불가)

// 어픽스 수치 규약:
//  mods: *Mul 키는 곱연산, *Add 키는 합연산으로 스택 수만큼 반영(applyAffixes).
//  trigger: {event, chance, effect, power} — event 일치 시에만 추첨 1회(affixTriggerCheck).
//  maxStacks: 같은 어픽스 중복 상한. 상한 도달 어픽스는 추첨 풀에서 제외된다.
//  weight: 추첨 가중치.
export const ELITE_AFFIXES = Object.freeze([
  { id: 'brutal', name: '잔혹한', weight: 10, maxStacks: 3,
    mods: { atkMul: 1.15 }, trigger: { event: 'on_hit', chance: 0.15, effect: 'bleed', power: 0.3 } },
  { id: 'armored', name: '갑주 입은', weight: 10, maxStacks: 3,
    mods: { defAdd: 4, hpMul: 1.1 }, trigger: { event: 'on_hurt', chance: 0.2, effect: 'thorns', power: 0.2 } },
  { id: 'swift', name: '날렵한', weight: 9, maxStacks: 2,
    mods: { spdAdd: 3, critAdd: 0.05 }, trigger: { event: 'on_turn_start', chance: 0.25, effect: 'extra_move', power: 1 } },
  { id: 'vampiric', name: '흡혈의', weight: 7, maxStacks: 2,
    mods: { lifestealAdd: 0.1 }, trigger: { event: 'on_hit', chance: 0.3, effect: 'drain', power: 0.5 } },
  { id: 'burning', name: '타오르는', weight: 8, maxStacks: 2,
    mods: { atkMul: 1.08 }, trigger: { event: 'on_hit', chance: 0.25, effect: 'burn', power: 0.4 } },
  { id: 'frozen', name: '얼어붙은', weight: 8, maxStacks: 2,
    mods: { defAdd: 2 }, trigger: { event: 'on_hurt', chance: 0.25, effect: 'chill', power: 0.3 } },
  { id: 'venomous', name: '맹독의', weight: 8, maxStacks: 2,
    mods: { atkMul: 1.05 }, trigger: { event: 'on_hit', chance: 0.3, effect: 'poison', power: 0.35 } },
  { id: 'cursed', name: '저주받은', weight: 6, maxStacks: 2,
    mods: { hpMul: 1.15 }, trigger: { event: 'on_death', chance: 0.5, effect: 'curse_burst', power: 0.8 } },
  { id: 'explosive', name: '폭발하는', weight: 5, maxStacks: 1,
    mods: { hpMul: 0.9, atkMul: 1.1 }, trigger: { event: 'on_death', chance: 1, effect: 'explode', power: 1.2 } },
  { id: 'regenerating', name: '재생하는', weight: 7, maxStacks: 2,
    mods: { hpMul: 1.2 }, trigger: { event: 'on_turn_start', chance: 0.6, effect: 'regen', power: 0.05 } },
  { id: 'shielded', name: '수호막의', weight: 7, maxStacks: 2,
    mods: { defAdd: 3 }, trigger: { event: 'on_turn_start', chance: 0.4, effect: 'shield', power: 0.1 } },
  { id: 'enraged', name: '격노한', weight: 7, maxStacks: 2,
    mods: { atkMul: 1.1, defAdd: -2 }, trigger: { event: 'on_low_hp', chance: 0.7, effect: 'rage', power: 0.3 } },
  { id: 'spectral', name: '유령 같은', weight: 5, maxStacks: 1,
    mods: { spdAdd: 2 }, trigger: { event: 'on_hurt', chance: 0.2, effect: 'phase', power: 1 } },
  { id: 'summoner', name: '소환하는', weight: 4, maxStacks: 1,
    mods: { hpMul: 1.1 }, trigger: { event: 'on_turn_start', chance: 0.2, effect: 'summon', power: 1 } },
  { id: 'reflecting', name: '반사하는', weight: 5, maxStacks: 2,
    mods: { defAdd: 2 }, trigger: { event: 'on_hurt', chance: 0.3, effect: 'reflect', power: 0.25 } },
  { id: 'draining', name: '고갈시키는', weight: 6, maxStacks: 2,
    mods: { atkMul: 1.05 }, trigger: { event: 'on_hit', chance: 0.25, effect: 'mp_drain', power: 0.2 } },
  { id: 'colossal', name: '거대한', weight: 5, maxStacks: 2,
    mods: { hpMul: 1.35, spdAdd: -2 }, trigger: { event: 'always', chance: 1, effect: 'knockback_resist', power: 1 } },
  { id: 'assassin', name: '암살자의', weight: 5, maxStacks: 2,
    mods: { critAdd: 0.12, spdAdd: 2 }, trigger: { event: 'on_hit', chance: 0.2, effect: 'execute', power: 0.5 } },
  { id: 'abyss_touched', name: '심연에 닿은', weight: 3, maxStacks: 1,
    mods: { hpMul: 1.25, atkMul: 1.2 }, trigger: { event: 'on_turn_start', chance: 0.3, effect: 'dread_aura', power: 0.15 } },
  { id: 'gilded', name: '금빛의', weight: 3, maxStacks: 1,
    mods: { hpMul: 1.05 }, trigger: { event: 'on_death', chance: 1, effect: 'gold_burst', power: 2 } },
]);

const AFFIX_BY_ID = new Map(ELITE_AFFIXES.map((a) => [a.id, a]));

export function getAffix(id) {
  return AFFIX_BY_ID.get(id) || null;
}

// 종족 4종: weaknesses/resistances는 속성 피해 배율(미기재 속성 = 1),
// dropWeights는 카테고리별 상대 가중치(정규화는 speciesDropWeights).
export const SPECIES = Object.freeze([
  { id: 'undead', name: '언데드',
    weaknesses: { holy: 1.6, fire: 1.3 }, resistances: { poison: 0.2, dark: 0.6, bleed: 0.3 },
    dropWeights: { gold: 20, material: 35, consumable: 15, gem: 10, relic: 5 } },
  { id: 'demon', name: '악마',
    weaknesses: { holy: 1.5, ice: 1.25 }, resistances: { fire: 0.4, dark: 0.7 },
    dropWeights: { gold: 30, material: 20, consumable: 10, gem: 20, relic: 10 } },
  { id: 'fallen', name: '타락자',
    weaknesses: { holy: 1.35, lightning: 1.2 }, resistances: { dark: 0.8, curse: 0.5 },
    dropWeights: { gold: 35, material: 20, consumable: 20, gem: 12, relic: 8 } },
  { id: 'abyssal', name: '심연체',
    weaknesses: { holy: 1.4, fire: 1.2 }, resistances: { dark: 0.3, ice: 0.7, poison: 0.5 },
    dropWeights: { gold: 15, material: 25, consumable: 8, gem: 25, relic: 17 } },
]);

const SPECIES_BY_ID = new Map(SPECIES.map((s) => [s.id, s]));

export function getSpecies(id) {
  return SPECIES_BY_ID.get(id) || null;
}

// rng 이중 형식 지원: 함수형 rng()와 엔진 형식 { next() } 모두 [0,1) 추첨 1회.
// 그 외 형식/비유한 값은 0으로 취급(결정론 유지). 범위 밖 값은 [0,1)로 클램프.
function drawRng(rng) {
  let value;
  if (typeof rng === 'function') value = rng();
  else if (rng && typeof rng.next === 'function') value = rng.next();
  else return 0;
  if (!Number.isFinite(value)) return 0;
  return Math.min(0.999999, Math.max(0, value));
}

function countStacks(ids) {
  const counts = {};
  if (!Array.isArray(ids)) return counts;
  for (const id of ids) {
    if (AFFIX_BY_ID.has(id)) counts[id] = (counts[id] || 0) + 1;
  }
  return counts;
}

// 정예 어픽스 추첨: count개(총 상한 MAX_ELITE_AFFIXES, 기존 보유분 포함)를
// 가중치로 뽑는다. 같은 어픽스는 maxStacks까지만 중복 허용되며,
// 상한에 닿은 어픽스는 풀에서 빠져 다음 추첨이 다른 어픽스로 간다.
// opts.existing: 이미 보유한 어픽스 id 배열(스택 계산에 포함, 반환에는 미포함).
// 반환: 새로 뽑힌 id 배열(중복 포함 가능). 풀 소진 시 그때까지만 반환.
export function rollEliteAffixes(rng, count, opts = {}) {
  const existing = Array.isArray(opts.existing) ? opts.existing : [];
  const stacks = countStacks(existing);
  const room = Math.max(0, MAX_ELITE_AFFIXES - existing.filter((id) => AFFIX_BY_ID.has(id)).length);
  const want = Math.min(room, Math.max(0, Math.floor(Number.isFinite(count) ? count : 0)));
  const rolled = [];
  for (let n = 0; n < want; n += 1) {
    const pool = ELITE_AFFIXES.filter((a) => (stacks[a.id] || 0) < a.maxStacks);
    if (pool.length === 0) break;
    const total = pool.reduce((sum, a) => sum + a.weight, 0);
    const roll = drawRng(rng) * total;
    let acc = 0;
    let picked = pool[pool.length - 1];
    for (const a of pool) {
      acc += a.weight;
      if (roll < acc) { picked = a; break; }
    }
    rolled.push(picked.id);
    stacks[picked.id] = (stacks[picked.id] || 0) + 1;
  }
  return rolled;
}

const MUL_KEYS = ['hpMul', 'atkMul'];
const ADD_KEYS = ['defAdd', 'spdAdd', 'critAdd', 'lifestealAdd'];

// 어픽스 수치 합산: 스택은 maxStacks까지만 반영하고 초과분은 capped로 보고한다.
// 알 수 없는 id는 ignored로 보고하고 수치에 넣지 않는다. 입력 불변.
// base: {hp, atk, def, spd, crit?, lifesteal?}
export function applyAffixes(base, affixIds) {
  const src = base && typeof base === 'object' ? base : {};
  const stats = {
    hp: Number.isFinite(src.hp) ? src.hp : 0,
    atk: Number.isFinite(src.atk) ? src.atk : 0,
    def: Number.isFinite(src.def) ? src.def : 0,
    spd: Number.isFinite(src.spd) ? src.spd : 0,
    crit: Number.isFinite(src.crit) ? src.crit : 0,
    lifesteal: Number.isFinite(src.lifesteal) ? src.lifesteal : 0,
  };
  const counts = countStacks(affixIds);
  const ignored = Array.isArray(affixIds)
    ? [...new Set(affixIds.filter((id) => !AFFIX_BY_ID.has(id)))]
    : [];
  const capped = [];
  const applied = {};
  const mul = { hpMul: 1, atkMul: 1 };
  const add = { defAdd: 0, spdAdd: 0, critAdd: 0, lifestealAdd: 0 };
  for (const [id, n] of Object.entries(counts)) {
    const affix = AFFIX_BY_ID.get(id);
    const used = Math.min(n, affix.maxStacks);
    if (n > used) capped.push(id);
    applied[id] = used;
    for (let i = 0; i < used; i += 1) {
      for (const key of MUL_KEYS) if (Number.isFinite(affix.mods[key])) mul[key] *= affix.mods[key];
      for (const key of ADD_KEYS) if (Number.isFinite(affix.mods[key])) add[key] += affix.mods[key];
    }
  }
  stats.hp = Math.round(stats.hp * mul.hpMul);
  stats.atk = Math.round(stats.atk * mul.atkMul);
  stats.def += add.defAdd;
  stats.spd = Math.max(0, stats.spd + add.spdAdd);
  stats.crit = Math.min(0.95, Math.max(0, stats.crit + add.critAdd));
  stats.lifesteal = Math.max(0, stats.lifesteal + add.lifestealAdd);
  return { stats, applied, capped, ignored };
}

// 발동 판정: event가 어픽스 trigger와 다르면 추첨 없이 미발동(결정론/추첨 횟수 고정).
// 스택이 늘면 확률이 오르되 TRIGGER_CHANCE_CAP을 넘지 않는다.
// chance가 1인 확정 발동(폭발/금빛 등)도 상한 적용 없이 그대로 발동한다.
export function affixTriggerCheck(affixId, event, rng, stacks = 1) {
  const affix = AFFIX_BY_ID.get(affixId);
  if (!affix) return { triggered: false, reason: 'unknown_affix', chance: 0, effect: null, power: 0 };
  const t = affix.trigger;
  if (t.event !== event && t.event !== 'always') {
    return { triggered: false, reason: 'event_mismatch', chance: 0, effect: t.effect, power: t.power };
  }
  const usedStacks = Math.min(affix.maxStacks, Math.max(1, Math.floor(Number.isFinite(stacks) ? stacks : 1)));
  const chance = t.chance >= 1
    ? 1
    : Math.round(Math.min(TRIGGER_CHANCE_CAP, t.chance * (1 + 0.5 * (usedStacks - 1))) * 10000) / 10000;
  if (chance >= 1) {
    return { triggered: true, reason: 'guaranteed', chance, effect: t.effect, power: t.power };
  }
  const roll = drawRng(rng);
  return {
    triggered: roll < chance,
    reason: roll < chance ? 'rolled' : 'missed',
    chance, effect: t.effect, power: t.power,
  };
}

// 속성 피해 배율: 약점 >1, 저항 <1, 미기재 속성 1. 알 수 없는 종족은 null.
export function weaknessMultiplier(speciesId, element) {
  const species = SPECIES_BY_ID.get(speciesId);
  if (!species) return null;
  if (Number.isFinite(species.weaknesses[element])) return species.weaknesses[element];
  if (Number.isFinite(species.resistances[element])) return species.resistances[element];
  return 1;
}

// 종족 드롭 가중치 정규화(합=1). 정예 어픽스 수가 늘수록 gem/relic 비중이 오른다.
// 알 수 없는 종족은 null.
export function speciesDropWeights(speciesId, eliteAffixCount = 0) {
  const species = SPECIES_BY_ID.get(speciesId);
  if (!species) return null;
  const elite = Math.min(MAX_ELITE_AFFIXES, Math.max(0, Math.floor(Number.isFinite(eliteAffixCount) ? eliteAffixCount : 0)));
  const weights = { ...species.dropWeights };
  weights.gem *= 1 + 0.25 * elite;
  weights.relic *= 1 + 0.5 * elite;
  const total = Object.values(weights).reduce((sum, w) => sum + w, 0);
  const normalized = {};
  for (const [key, w] of Object.entries(weights)) normalized[key] = w / total;
  return normalized;
}

// 도감 보너스 단계: 종족별 누적 처치수 기준. 보너스는 누적값(단계 도달 시 총량).
export const BESTIARY_TIERS = Object.freeze([
  { kills: 1, dmgBonusPct: 1, dropBonusPct: 0 },
  { kills: 10, dmgBonusPct: 3, dropBonusPct: 2 },
  { kills: 25, dmgBonusPct: 5, dropBonusPct: 4 },
  { kills: 50, dmgBonusPct: 8, dropBonusPct: 6 },
  { kills: 100, dmgBonusPct: 12, dropBonusPct: 10 },
]);

// 처치수 -> 현재 단계(-1 = 미도달)와 누적 보너스.
export function bestiaryBonus(kills) {
  const n = Number.isFinite(kills) ? Math.max(0, Math.floor(kills)) : 0;
  let tier = -1;
  for (let i = 0; i < BESTIARY_TIERS.length; i += 1) {
    if (n >= BESTIARY_TIERS[i].kills) tier = i;
  }
  if (tier < 0) return { tier: -1, dmgBonusPct: 0, dropBonusPct: 0 };
  const t = BESTIARY_TIERS[tier];
  return { tier, dmgBonusPct: t.dmgBonusPct, dropBonusPct: t.dropBonusPct };
}

// 도감 상태: 본체가 저장/복원하는 평범한 객체. seenKillIds는 처치 이벤트
// 멱등 키 집합으로, 재접속/재전송 시 같은 처치가 두 번 세어지는 것을 막는다.
// (키를 지우면 중복 차단이 풀리므로 본체는 임의로 비우지 않는다.)
export function createBestiaryState() {
  return { kills: {}, seenKillIds: {}, claimedTier: {} };
}

function cloneState(state) {
  const src = state && typeof state === 'object' ? state : {};
  return {
    kills: { ...(src.kills || {}) },
    seenKillIds: { ...(src.seenKillIds || {}) },
    claimedTier: { ...(src.claimedTier || {}) },
  };
}

// 처치 기록(멱등): killEventId가 이미 본 키면 처치수를 올리지 않고 duplicate로 반환.
// killEventId 없는 기록은 거부한다(익명 처치는 중복 판정이 불가능하므로).
// 반환: {ok, duplicate, reason, state(새 객체), kills, bonus}
export function recordKill(state, speciesId, killEventId) {
  const next = cloneState(state);
  if (!SPECIES_BY_ID.has(speciesId)) {
    return { ok: false, duplicate: false, reason: 'unknown_species', state: next, kills: 0, bonus: bestiaryBonus(0) };
  }
  if (typeof killEventId !== 'string' || killEventId.length === 0) {
    return {
      ok: false, duplicate: false, reason: 'missing_kill_id', state: next,
      kills: next.kills[speciesId] || 0, bonus: bestiaryBonus(next.kills[speciesId] || 0),
    };
  }
  if (next.seenKillIds[killEventId]) {
    return {
      ok: true, duplicate: true, reason: 'duplicate_kill', state: next,
      kills: next.kills[speciesId] || 0, bonus: bestiaryBonus(next.kills[speciesId] || 0),
    };
  }
  next.seenKillIds[killEventId] = true;
  next.kills[speciesId] = (next.kills[speciesId] || 0) + 1;
  return {
    ok: true, duplicate: false, reason: 'recorded', state: next,
    kills: next.kills[speciesId], bonus: bestiaryBonus(next.kills[speciesId]),
  };
}

// 도감 보너스 수령(단계당 1회): 도달 단계가 수령 단계보다 높을 때만
// 차분(dmg/drop %)을 지급하고 수령 단계를 올린다. 재수령/미도달은 0 지급이며
// 미도달 수령 시도가 이후 수령을 소모하지 않는다.
export function claimBestiaryBonus(state, speciesId) {
  const next = cloneState(state);
  if (!SPECIES_BY_ID.has(speciesId)) {
    return { ok: false, reason: 'unknown_species', state: next, granted: { dmgBonusPct: 0, dropBonusPct: 0 }, tier: -1 };
  }
  const bonus = bestiaryBonus(next.kills[speciesId] || 0);
  const claimed = Number.isFinite(next.claimedTier[speciesId]) ? next.claimedTier[speciesId] : -1;
  if (bonus.tier <= claimed) {
    return {
      ok: true, reason: bonus.tier < 0 ? 'no_tier' : 'already_claimed', state: next,
      granted: { dmgBonusPct: 0, dropBonusPct: 0 }, tier: bonus.tier,
    };
  }
  const prev = claimed >= 0 ? BESTIARY_TIERS[claimed] : { dmgBonusPct: 0, dropBonusPct: 0 };
  next.claimedTier[speciesId] = bonus.tier;
  return {
    ok: true, reason: 'granted', state: next,
    granted: {
      dmgBonusPct: bonus.dmgBonusPct - prev.dmgBonusPct,
      dropBonusPct: bonus.dropBonusPct - prev.dropBonusPct,
    },
    tier: bonus.tier,
  };
}

// 전 종족 합산 보너스(표시/상한 확인용). 종족별 보너스는 해당 종족 상대 전용이라
// 합산값 자체를 전투에 그대로 쓰지 않는다.
export function totalBestiaryBonus(state) {
  const src = state && typeof state === 'object' ? state : {};
  const kills = src.kills || {};
  let dmgBonusPct = 0;
  let dropBonusPct = 0;
  for (const species of SPECIES) {
    const bonus = bestiaryBonus(kills[species.id] || 0);
    dmgBonusPct += bonus.dmgBonusPct;
    dropBonusPct += bonus.dropBonusPct;
  }
  return { dmgBonusPct, dropBonusPct };
}

export function validateMonsterBestiaryData() {
  const errors = [];
  if (ELITE_AFFIXES.length !== 20) errors.push('elite affixes must be 20');
  const affixIds = new Set();
  for (const a of ELITE_AFFIXES) {
    if (affixIds.has(a.id)) errors.push(`duplicate affix id: ${a.id}`);
    affixIds.add(a.id);
    if (!(a.weight > 0)) errors.push(`${a.id} weight must be > 0`);
    if (!(a.maxStacks >= 1 && a.maxStacks <= MAX_ELITE_AFFIXES)) errors.push(`${a.id} maxStacks out of range`);
    if (!a.trigger || !(a.trigger.chance > 0 && a.trigger.chance <= 1)) errors.push(`${a.id} trigger chance invalid`);
    if (!a.trigger || !a.trigger.event || !a.trigger.effect) errors.push(`${a.id} trigger missing event/effect`);
    for (const key of MUL_KEYS) {
      if (a.mods[key] !== undefined && !(a.mods[key] > 0)) errors.push(`${a.id} mods.${key} must be > 0`);
    }
  }
  if (SPECIES.length !== 4) errors.push('species must be 4');
  const speciesIds = new Set();
  for (const s of SPECIES) {
    if (speciesIds.has(s.id)) errors.push(`duplicate species id: ${s.id}`);
    speciesIds.add(s.id);
    for (const [element, mul] of Object.entries(s.weaknesses)) {
      if (!(mul > 1)) errors.push(`${s.id} weakness ${element} must be > 1`);
      if (s.resistances[element] !== undefined) errors.push(`${s.id} ${element} both weak and resistant`);
    }
    for (const [element, mul] of Object.entries(s.resistances)) {
      if (!(mul >= 0 && mul < 1)) errors.push(`${s.id} resistance ${element} must be in [0,1)`);
    }
    const total = Object.values(s.dropWeights).reduce((sum, w) => sum + w, 0);
    if (!(total > 0)) errors.push(`${s.id} dropWeights total must be > 0`);
    for (const [key, w] of Object.entries(s.dropWeights)) {
      if (!(w >= 0)) errors.push(`${s.id} dropWeights.${key} must be >= 0`);
    }
  }
  for (let i = 1; i < BESTIARY_TIERS.length; i += 1) {
    if (!(BESTIARY_TIERS[i].kills > BESTIARY_TIERS[i - 1].kills)) errors.push('bestiary tiers kills must increase');
    if (BESTIARY_TIERS[i].dmgBonusPct < BESTIARY_TIERS[i - 1].dmgBonusPct) errors.push('bestiary dmg bonus must not decrease');
  }
  return errors;
}
