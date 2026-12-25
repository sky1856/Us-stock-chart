// 《잿빛 길드: 심연의 상인》 — 무기군 숙련도/각성 순수 모듈 (MUSE, 블록21)
// 규칙: 화면·전역 상태 접근 없음, 무작위는 인자 rng(함수 또는 {next()})만 사용.
// 모든 함수는 입력을 변형하지 않고 새 상태를 반환한다(순수 함수).
// 멱등(닷 요구): 성공한 이벤트의 eventId를 state.processedEventIds에 기록한다.
// 같은 eventId 재처리(종류·무기군이 달라도)는 duplicate:true로 무변화 반환해
// 재시도/재접속 시 숙련도·각성이 이중 적용되지 않는다. 실패한 이벤트는 기록하지
// 않으므로, 원인을 고쳐 같은 eventId로 다시 보낼 수 있다.
// 수치는 테스트 가설이며 밸런스 확정 시 이 파일 안에서만 조정한다.

export const MAX_MASTERY_LEVEL = 10;
export const AWAKEN_LEVEL = 8;
// 누적 숙련도 임계값: index+1 = 레벨. 마지막 값이 상한(MAX_XP)이다.
export const LEVEL_THRESHOLDS = Object.freeze(
  [0, 50, 120, 220, 350, 520, 730, 990, 1310, 1700],
);
export const MAX_XP = LEVEL_THRESHOLDS[LEVEL_THRESHOLDS.length - 1];

// 무기군 4종: 대검/지팡이/쌍단검/방패.
// perLevel: 레벨당 보너스(레벨1은 0). skill: 기본기, variants: 각성 변형 2종 중 택1.
export const WEAPON_FAMILIES = Object.freeze([
  {
    id: 'greatsword', name: '대검', role: 'striker',
    perLevel: { atk: 1.2, def: 0.2 },
    skill: { id: 'gs_ash_cleave', name: '잿빛 가르기', power: 1.6, cooldown: 2 },
    variants: [
      { id: 'gs_ember_arc', name: '불씨 호선', power: 2.1, cooldown: 3, effect: '광역 베기 + 화상' },
      { id: 'gs_grave_breaker', name: '묘비 파쇄', power: 2.6, cooldown: 4, effect: '단일 강타 + 방어 파괴' },
    ],
  },
  {
    id: 'staff', name: '지팡이', role: 'caster',
    perLevel: { atk: 0.9, mp: 3 },
    skill: { id: 'st_abyss_bolt', name: '심연 화살', power: 1.5, cooldown: 1 },
    variants: [
      { id: 'st_salt_storm', name: '소금 폭풍', power: 2.0, cooldown: 3, effect: '광역 마법 + 둔화' },
      { id: 'st_echo_mend', name: '메아리 치유', power: 1.9, cooldown: 3, effect: '아군 치유 + 마나 회복' },
    ],
  },
  {
    id: 'twin_daggers', name: '쌍단검', role: 'assassin',
    perLevel: { atk: 0.8, crit: 0.01, spd: 0.3 },
    skill: { id: 'td_twin_fang', name: '쌍엄니', power: 1.4, cooldown: 1 },
    variants: [
      { id: 'td_shadow_dance', name: '그림자 춤', power: 2.2, cooldown: 3, effect: '연속 찌르기 + 회피 상승' },
      { id: 'td_venom_ledger', name: '독의 장부', power: 1.8, cooldown: 2, effect: '중독 누적 + 치명타 시 폭발' },
    ],
  },
  {
    id: 'shield', name: '방패', role: 'tank',
    perLevel: { def: 1.1, block: 0.015 },
    skill: { id: 'sh_oath_guard', name: '맹세의 수호', power: 1.2, cooldown: 2 },
    variants: [
      { id: 'sh_last_bastion', name: '최후의 보루', power: 1.7, cooldown: 4, effect: '파티 피해 흡수 + 반격' },
      { id: 'sh_judgement_ram', name: '심판의 돌진', power: 2.0, cooldown: 3, effect: '돌진 기절 + 방어 상승' },
    ],
  },
]);

const FAMILY_BY_ID = new Map(WEAPON_FAMILIES.map((f) => [f.id, f]));

export function getWeaponFamily(familyId) {
  return FAMILY_BY_ID.get(familyId) || null;
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function clampXp(xp) {
  if (!isFiniteNumber(xp) || xp <= 0) return 0;
  return Math.min(xp, MAX_XP);
}

export function levelForXp(xp) {
  const x = clampXp(xp);
  let level = 1;
  for (let i = 0; i < LEVEL_THRESHOLDS.length; i += 1) {
    if (x >= LEVEL_THRESHOLDS[i]) level = i + 1;
  }
  return Math.min(level, MAX_MASTERY_LEVEL);
}

// 다음 레벨까지 남은 숙련도. 최대 레벨이면 0, 미지/비정상 입력도 안전하게 처리.
export function xpToNextLevel(xp) {
  const x = clampXp(xp);
  const level = levelForXp(x);
  if (level >= MAX_MASTERY_LEVEL) return 0;
  return LEVEL_THRESHOLDS[level] - x;
}

function emptyFamilyState() {
  return { xp: 0, level: 1, awakened: false, variantId: null };
}

export function createMasteryState() {
  const families = {};
  for (const f of WEAPON_FAMILIES) families[f.id] = emptyFamilyState();
  return { families, processedEventIds: [] };
}

// 외부에서 들어온 상태를 방어적으로 정규화한다: 미지 무기군은 버리고,
// NaN/음수 xp는 0, 상한 초과 xp는 MAX_XP로 자르며, 레벨은 xp에서 재계산한다.
// 각성 변형이 해당 무기군 소속이 아니면 각성을 취소한 것으로 본다.
export function normalizeMasteryState(state) {
  const base = createMasteryState();
  if (!state || typeof state !== 'object') return base;
  const src = (state.families && typeof state.families === 'object')
    ? state.families : {};
  for (const f of WEAPON_FAMILIES) {
    const raw = src[f.id];
    if (!raw || typeof raw !== 'object') continue;
    const xp = clampXp(raw.xp);
    const variant = f.variants.find((v) => v.id === raw.variantId) || null;
    const awakened = raw.awakened === true && variant !== null;
    base.families[f.id] = {
      xp,
      level: levelForXp(xp),
      awakened,
      variantId: awakened ? variant.id : null,
    };
  }
  if (Array.isArray(state.processedEventIds)) {
    base.processedEventIds = [...new Set(
      state.processedEventIds.filter(
        (id) => typeof id === 'string' && id.length > 0,
      ),
    )];
  }
  return base;
}

function validEventId(eventId) {
  return typeof eventId === 'string' && eventId.length > 0;
}

function fail(state, error) {
  return { ok: false, error, duplicate: false, state };
}

// rng는 함수(() => [0,1)) 또는 엔진 형식 {next()} 둘 다 받는다.
// 반환값이 NaN/범위 밖이어도 인덱스를 안전하게 접는다. rng 없으면 0(첫 변형).
export function drawRng(rng) {
  let v = 0;
  if (typeof rng === 'function') v = rng();
  else if (rng && typeof rng.next === 'function') v = rng.next();
  if (!isFiniteNumber(v)) return 0;
  return v - Math.floor(v); // [0,1)로 접기 (음수·1 이상 포함)
}

// 숙련도 누적. event: {eventId, family, amount}
// 반환: {ok, error?, duplicate, state, gained, capped, levelBefore, levelAfter, leveledUp}
export function gainMastery(state, event) {
  const current = normalizeMasteryState(state);
  const ev = (event && typeof event === 'object') ? event : {};
  if (!validEventId(ev.eventId)) return fail(current, 'invalid_event_id');
  if (current.processedEventIds.includes(ev.eventId)) {
    const fam = getWeaponFamily(ev.family);
    const level = fam ? current.families[fam.id].level : null;
    return {
      ok: true, duplicate: true, state: current,
      gained: 0, capped: false, levelBefore: level, levelAfter: level,
      leveledUp: false,
    };
  }
  const fam = getWeaponFamily(ev.family);
  if (!fam) return fail(current, 'unknown_family');
  if (!isFiniteNumber(ev.amount) || ev.amount <= 0) {
    return fail(current, 'invalid_amount'); // 음수·0·NaN·Infinity·문자열 거부
  }
  const before = current.families[fam.id];
  const xpAfter = Math.min(before.xp + ev.amount, MAX_XP); // 최대 초과분은 버림
  const gained = xpAfter - before.xp;
  const next = normalizeMasteryState(current);
  next.families[fam.id] = {
    ...before, xp: xpAfter, level: levelForXp(xpAfter),
  };
  next.processedEventIds = [...current.processedEventIds, ev.eventId];
  return {
    ok: true, duplicate: false, state: next,
    gained,
    capped: gained < ev.amount,
    levelBefore: before.level,
    levelAfter: next.families[fam.id].level,
    leveledUp: next.families[fam.id].level > before.level,
  };
}

// 각성: 레벨 AWAKEN_LEVEL 이상에서 1회만, 변형 2종 중 택1(명시 또는 rng).
// event: {eventId, family, variantId?}, rng는 variantId 없을 때만 사용.
// 재각성(다른 eventId)은 already_awakened로 거부하고 상태를 바꾸지 않는다.
// 같은 eventId 재처리는 duplicate로 무변화(멱등).
export function awakenMastery(state, event, rng) {
  const current = normalizeMasteryState(state);
  const ev = (event && typeof event === 'object') ? event : {};
  if (!validEventId(ev.eventId)) return fail(current, 'invalid_event_id');
  if (current.processedEventIds.includes(ev.eventId)) {
    const fam = getWeaponFamily(ev.family);
    return {
      ok: true, duplicate: true, state: current,
      variantId: fam ? current.families[fam.id].variantId : null,
    };
  }
  const fam = getWeaponFamily(ev.family);
  if (!fam) return fail(current, 'unknown_family');
  const before = current.families[fam.id];
  if (before.awakened) return fail(current, 'already_awakened');
  if (before.level < AWAKEN_LEVEL) return fail(current, 'not_eligible');
  let variant = null;
  if (ev.variantId !== undefined && ev.variantId !== null) {
    variant = fam.variants.find((v) => v.id === ev.variantId) || null;
    if (!variant) return fail(current, 'unknown_variant');
  } else {
    const idx = Math.floor(drawRng(rng) * fam.variants.length)
      % fam.variants.length;
    variant = fam.variants[idx];
  }
  const next = normalizeMasteryState(current);
  next.families[fam.id] = { ...before, awakened: true, variantId: variant.id };
  next.processedEventIds = [...current.processedEventIds, ev.eventId];
  return { ok: true, duplicate: false, state: next, variantId: variant.id };
}

// 통합 이벤트 처리: {type:'gain'|'awaken', ...} — eventId 멱등은 종류를 가로질러 적용.
export function applyMasteryEvent(state, event, rng) {
  const ev = (event && typeof event === 'object') ? event : {};
  if (ev.type === 'gain') return gainMastery(state, ev);
  if (ev.type === 'awaken') return awakenMastery(state, ev, rng);
  return fail(normalizeMasteryState(state), 'unknown_event_type');
}

// 현재 보너스 조회. 미지 무기군은 null. 각성 시 기본기가 변형 스킬로 교체된다.
export function masteryBonus(state, familyId) {
  const fam = getWeaponFamily(familyId);
  if (!fam) return null;
  const s = normalizeMasteryState(state).families[fam.id];
  const steps = s.level - 1;
  const bonus = {};
  for (const [key, per] of Object.entries(fam.perLevel)) {
    bonus[key] = Math.round(per * steps * 1000) / 1000;
  }
  const variant = s.awakened
    ? fam.variants.find((v) => v.id === s.variantId) : null;
  return {
    family: fam.id, name: fam.name,
    xp: s.xp, level: s.level, maxLevel: MAX_MASTERY_LEVEL,
    xpToNext: xpToNextLevel(s.xp),
    awakened: s.awakened, variantId: s.variantId,
    canAwaken: !s.awakened && s.level >= AWAKEN_LEVEL,
    bonus,
    skill: variant
      ? { ...variant, awakened: true }
      : { ...fam.skill, effect: null, awakened: false },
  };
}
