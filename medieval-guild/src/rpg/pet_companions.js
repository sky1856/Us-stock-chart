// 《잿빛 길드: 심연의 상인》 — 펫 동행 모듈 (MUSE, 블록 22)
// 펫 6종 영입 · 진화 1~3성 · 동시 1마리 장착 · 자동루팅 반경 · 패시브.
// 순수 함수만: 화면 접근·전역 난수 금지, 상태는 입력으로 받아 새
// 객체로 반환하고 입력은 절대 변형하지 않는다. 난수는 함수 rng() 또는
// { next() } 객체 양쪽 호환이며 rollRecruitAttempt 에서만 소비한다.
//
// 닷 ACK 핵심 (전리품 중복 수령 차단):
// - 자동루팅은 dropId 단위로 멱등하다. 이미 처리한 dropId 는
//   state.lootedDropIds 에 남아, 처리 ID 를 재사용해 같은 드롭을 다시
//   제출해도 두 번째 수령은 일어나지 않는다. 한 번의 호출 안에 같은
//   dropId 가 두 번 들어와도 첫 번째만 수령한다.
// - dropId 가 없는 드롭은 멱등성을 보장할 수 없으므로 자동루팅하지
//   않는다 (수동 수령은 본체 몫).
// - 보호 전리품(protected:true, 또는 소유자가 본인이 아닌 드롭)은
//   반경 안에 있어도 자동루팅 대상에서 제외한다. 보호가 풀린 뒤
//   (protected:false 로 다시 제출)에는 수령할 수 있다. 단, 이미
//   수령한 dropId 는 보호 여부와 무관하게 재수령 불가다.
//
// 상태 형태 (본체가 저장):
//   { pets: { [petId]: { stars: 1..3 } }, activePetId: string|null,
//     lootedDropIds: string[] }
// 손상된 상태(미지 펫, 성수 3 초과 위조, 미보유 펫 장착, 2마리 동시
// 장착 배열)는 정규화 단계에서 잘라내므로 위조 상태로 패시브·반경을
// 부풀리는 경로는 없다. validatePetState() 로 사유를 확인할 수 있다.
//
// 수치는 테스트 가설이다. 영입·진화 비용 차감과 전리품 지급 자체는
// 본체가 하며, 이 모듈은 판정과 새 상태 계산만 한다.

export const MAX_STARS = 3;
export const MAX_ACTIVE_PETS = 1;

// 패시브 스탯 키: 골드 획득량·드롭률·이동속도·경험치·생명력·모든 저항 (%p 또는 고정값)
export const PET_PASSIVE_STATS = Object.freeze([
  'goldFind', 'magicFind', 'moveSpeed', 'expGain', 'maxHp', 'allResist',
]);

// 펫 6종. passivePerStar: 1성 기준값, 성이 오를 때마다 같은 양이 더해진다.
// lootRadius: 1성 자동루팅 반경(타일), radiusPerStar 만큼 성마다 확장.
// req: 영입 해금 조건(레벨·신뢰). recruitCost: 영입 은화, evolveCost:
// 다음 성으로 올릴 때 드는 은화/조각 수 (2성, 3성 순).
export const PETS = Object.freeze([
  { id: 'pet_ash_fox', name: '잿빛 여우', rarity: 'common',
    passive: 'goldFind', passivePerStar: 4, lootRadius: 3, radiusPerStar: 1,
    req: { level: 1, trust: 0 }, recruitCost: 60, evolveCost: [80, 160], recruitChance: 0.8 },
  { id: 'pet_salt_crab', name: '소금 게', rarity: 'common',
    passive: 'maxHp', passivePerStar: 12, lootRadius: 2, radiusPerStar: 1,
    req: { level: 2, trust: 0 }, recruitCost: 70, evolveCost: [90, 180], recruitChance: 0.8 },
  { id: 'pet_grave_owl', name: '묘지 올빼미', rarity: 'rare',
    passive: 'magicFind', passivePerStar: 5, lootRadius: 4, radiusPerStar: 1,
    req: { level: 5, trust: 10 }, recruitCost: 180, evolveCost: [200, 400], recruitChance: 0.55 },
  { id: 'pet_tide_otter', name: '조수 수달', rarity: 'rare',
    passive: 'moveSpeed', passivePerStar: 3, lootRadius: 4, radiusPerStar: 1,
    req: { level: 6, trust: 15 }, recruitCost: 200, evolveCost: [220, 440], recruitChance: 0.55 },
  { id: 'pet_ember_whelp', name: '불씨 새끼용', rarity: 'epic',
    passive: 'expGain', passivePerStar: 4, lootRadius: 5, radiusPerStar: 1,
    req: { level: 10, trust: 30 }, recruitCost: 450, evolveCost: [500, 1000], recruitChance: 0.35 },
  { id: 'pet_abyss_jelly', name: '심연 해파리', rarity: 'epic',
    passive: 'allResist', passivePerStar: 3, lootRadius: 5, radiusPerStar: 2,
    req: { level: 12, trust: 40 }, recruitCost: 520, evolveCost: [560, 1120], recruitChance: 0.35 },
].map((p) => Object.freeze({
  ...p, req: Object.freeze({ ...p.req }), evolveCost: Object.freeze([...p.evolveCost]),
})));

const BY_ID = new Map(PETS.map((p) => [p.id, p]));
export function getPet(id) { return BY_ID.get(id) || null; }

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// rng: () => [0,1) 함수 또는 { next() } 객체. 잘못된 rng 는 null 을
// 반환해 호출이 실패로 끝나게 한다(전역 난수로 대체하지 않는다).
export function rngValue(rng) {
  const v = typeof rng === 'function'
    ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 0.999999) : null;
}

// ── 상태 정규화 ────────────────────────────────────────────────────
// 미지 펫 제거, 성수는 1..3 으로 자름(3 초과 위조는 3으로), 장착은
// 보유 펫 1마리만. activePetIds 배열이 들어오면(2마리 위조 포함)
// 첫 번째 보유 펫만 남긴다. lootedDropIds 는 문자열로 통일·중복 제거.
export function normalizePetState(state) {
  const src = isPlainObject(state) ? state : {};
  const pets = {};
  if (isPlainObject(src.pets)) {
    for (const [id, entry] of Object.entries(src.pets)) {
      if (!BY_ID.has(id)) continue;
      const stars = isPlainObject(entry) ? Math.floor(num(entry.stars, 1)) : 1;
      pets[id] = { stars: clamp(stars, 1, MAX_STARS) };
    }
  }
  let activePetId = null;
  const candidates = [];
  if (typeof src.activePetId === 'string') candidates.push(src.activePetId);
  if (Array.isArray(src.activePetIds)) candidates.push(...src.activePetIds);
  for (const id of candidates) {
    if (typeof id === 'string' && pets[id]) { activePetId = id; break; }
  }
  const lootedDropIds = [];
  if (Array.isArray(src.lootedDropIds)) {
    const seen = new Set();
    for (const id of src.lootedDropIds) {
      if (id === undefined || id === null || id === '') continue;
      const key = String(id);
      if (seen.has(key)) continue;
      seen.add(key);
      lootedDropIds.push(key);
    }
  }
  return { pets, activePetId, lootedDropIds };
}

export function createPetState() {
  return { pets: {}, activePetId: null, lootedDropIds: [] };
}

// 손상 사유 목록. 빈 배열이면 정상 상태다.
export function validatePetState(state) {
  const issues = [];
  if (!isPlainObject(state)) return ['not_an_object'];
  if (isPlainObject(state.pets)) {
    for (const [id, entry] of Object.entries(state.pets)) {
      if (!BY_ID.has(id)) { issues.push(`unknown_pet:${id}`); continue; }
      const stars = isPlainObject(entry) ? entry.stars : undefined;
      if (typeof stars !== 'number' || !Number.isFinite(stars)
        || Math.floor(stars) !== stars || stars < 1 || stars > MAX_STARS) {
        issues.push(`invalid_stars:${id}`);
      }
    }
  } else if (state.pets !== undefined) {
    issues.push('invalid_pets');
  }
  const owned = isPlainObject(state.pets) ? state.pets : {};
  if (Array.isArray(state.activePetIds) && state.activePetIds.length > MAX_ACTIVE_PETS) {
    issues.push('multiple_active_pets');
  }
  const active = typeof state.activePetId === 'string' ? state.activePetId : null;
  if (active && !owned[active]) issues.push(`active_not_owned:${active}`);
  if (Array.isArray(state.lootedDropIds)) {
    const seen = new Set();
    for (const id of state.lootedDropIds) {
      const key = String(id);
      if (seen.has(key)) { issues.push('duplicate_looted_drop_id'); break; }
      seen.add(key);
    }
  }
  return issues;
}

export function ownedPets(state) {
  const s = normalizePetState(state);
  return Object.entries(s.pets).map(([id, e]) => ({ pet: BY_ID.get(id), stars: e.stars }));
}

// ── 영입 ───────────────────────────────────────────────────────────
// 해금 판정: ctx.unlockedPetIds 에 있으면 해금, 없으면 레벨·신뢰 조건.
// ctx: { level, trust, silver, unlockedPetIds[] } — silver 를 주면
// 부족 시 차단하고, 안 주면 비용 판정은 본체에 맡긴다.
export function canRecruit(state, petId, ctx = {}) {
  const pet = getPet(petId);
  if (!pet) return { ok: false, reason: 'unknown_pet' };
  const s = normalizePetState(state);
  if (s.pets[pet.id]) return { ok: false, reason: 'already_owned' };
  const unlocked = Array.isArray(ctx.unlockedPetIds)
    ? ctx.unlockedPetIds.includes(pet.id)
    : num(ctx.level) >= pet.req.level && num(ctx.trust) >= pet.req.trust;
  if (!unlocked) return { ok: false, reason: 'not_unlocked', req: { ...pet.req } };
  if (typeof ctx.silver === 'number' && num(ctx.silver) < pet.recruitCost) {
    return { ok: false, reason: 'insufficient_silver', cost: pet.recruitCost };
  }
  return { ok: true, reason: null, cost: pet.recruitCost };
}

// 영입 실행. 실패하면 상태 무변경. 성공하면 1성으로 보유에 추가하고
// 장착은 바꾸지 않는다(장착은 equipPet 로 따로).
export function recruitPet(state, petId, ctx = {}) {
  const s = normalizePetState(state);
  const check = canRecruit(s, petId, ctx);
  if (!check.ok) return { ok: false, reason: check.reason, state: s, cost: 0 };
  const pet = getPet(petId);
  return {
    ok: true, reason: null, cost: pet.recruitCost, pet,
    state: { ...s, pets: { ...s.pets, [pet.id]: { stars: 1 } } },
  };
}

// 영입 시도 굴림(야생 조우 등). 확률은 펫 recruitChance, ctx.bonusChance
// (%p 아닌 0..1 가산, 상한 1). rng 가 잘못되면 실패로 끝난다.
export function rollRecruitAttempt(rng, petId, ctx = {}) {
  const pet = getPet(petId);
  if (!pet) return { ok: false, reason: 'unknown_pet', success: false };
  const v = rngValue(rng);
  if (v === null) return { ok: false, reason: 'invalid_rng', success: false };
  const chance = clamp(pet.recruitChance + num(ctx.bonusChance), 0, 1);
  return { ok: true, reason: null, success: v < chance, chance, roll: v };
}

// ── 진화 ───────────────────────────────────────────────────────────
// 1→2→3성. 3성에서 더 올리면 max_stars 로 차단한다. ctx.silver 를
// 주면 비용 부족도 차단한다.
export function evolveCost(petId, currentStars) {
  const pet = getPet(petId);
  if (!pet) return null;
  const stars = clamp(Math.floor(num(currentStars, 1)), 1, MAX_STARS);
  if (stars >= MAX_STARS) return null;
  return pet.evolveCost[stars - 1];
}

export function evolvePet(state, petId, ctx = {}) {
  const s = normalizePetState(state);
  const pet = getPet(petId);
  if (!pet) return { ok: false, reason: 'unknown_pet', state: s, cost: 0 };
  const entry = s.pets[pet.id];
  if (!entry) return { ok: false, reason: 'not_owned', state: s, cost: 0 };
  if (entry.stars >= MAX_STARS) return { ok: false, reason: 'max_stars', state: s, cost: 0 };
  const cost = pet.evolveCost[entry.stars - 1];
  if (typeof ctx.silver === 'number' && num(ctx.silver) < cost) {
    return { ok: false, reason: 'insufficient_silver', state: s, cost };
  }
  const stars = entry.stars + 1;
  return {
    ok: true, reason: null, cost, stars,
    state: { ...s, pets: { ...s.pets, [pet.id]: { stars } } },
  };
}

// ── 장착 (동시 1마리) ──────────────────────────────────────────────
// 배열로 2마리 이상을 한 번에 장착하려는 시도는 only_one_pet 으로
// 차단한다. 이미 다른 펫이 장착돼 있으면 교체된다(동시 장착 아님).
export function equipPet(state, petId) {
  const s = normalizePetState(state);
  if (Array.isArray(petId)) {
    if (petId.length !== 1) return { ok: false, reason: 'only_one_pet', state: s };
    petId = petId[0];
  }
  const pet = getPet(petId);
  if (!pet) return { ok: false, reason: 'unknown_pet', state: s };
  if (!s.pets[pet.id]) return { ok: false, reason: 'not_owned', state: s };
  return { ok: true, reason: null, state: { ...s, activePetId: pet.id } };
}

export function unequipPet(state) {
  const s = normalizePetState(state);
  return { ok: true, reason: null, state: { ...s, activePetId: null } };
}

export function activePet(state) {
  const s = normalizePetState(state);
  if (!s.activePetId) return null;
  return { pet: BY_ID.get(s.activePetId), stars: s.pets[s.activePetId].stars };
}

// ── 패시브 · 자동루팅 반경 ─────────────────────────────────────────
// 장착한 1마리만 적용된다. 보유만 한 펫은 패시브도 반경도 주지 않는다.
export function petPassive(state) {
  const stats = {};
  for (const key of PET_PASSIVE_STATS) stats[key] = 0;
  const active = activePet(state);
  if (active) stats[active.pet.passive] = active.pet.passivePerStar * active.stars;
  return stats;
}

export function lootRadius(state) {
  const active = activePet(state);
  if (!active) return 0;
  return active.pet.lootRadius + active.pet.radiusPerStar * (active.stars - 1);
}

// ── 자동루팅 ───────────────────────────────────────────────────────
// drops: [{ dropId, x, y, protected?, ownerId?, ... }] — 위치 대신
// distance 를 직접 줘도 된다. ctx: { x, y, playerId } 플레이어 위치.
// 수령 조건: 장착 펫 있음 + dropId 있음 + 미처리 ID + 보호 아님 +
// 반경 이내. 수령한 dropId 는 새 상태 lootedDropIds 에 기록되어
// 같은 드롭 재제출(처리 ID 재사용) 시 already_looted 로 차단된다.
// 반환 collected 는 원본 드롭 객체 참조 그대로(본체가 지급 처리).
export function autoLoot(state, drops, ctx = {}) {
  const s = normalizePetState(state);
  const radius = lootRadius(s);
  const collected = [];
  const skipped = [];
  if (!Array.isArray(drops)) return { state: s, collected, skipped, radius };
  const processed = new Set(s.lootedDropIds);
  const px = num(ctx.x); const py = num(ctx.y);
  for (const drop of drops) {
    if (!isPlainObject(drop)) { skipped.push({ dropId: null, reason: 'invalid_drop' }); continue; }
    const rawId = drop.dropId;
    if (rawId === undefined || rawId === null || rawId === '') {
      skipped.push({ dropId: null, reason: 'missing_drop_id' });
      continue;
    }
    const dropId = String(rawId);
    if (processed.has(dropId)) { skipped.push({ dropId, reason: 'already_looted' }); continue; }
    if (radius <= 0) { skipped.push({ dropId, reason: 'no_active_pet' }); continue; }
    const isProtected = drop.protected === true
      || (drop.ownerId !== undefined && drop.ownerId !== null
        && String(drop.ownerId) !== String(ctx.playerId ?? ''));
    if (isProtected) { skipped.push({ dropId, reason: 'protected' }); continue; }
    const distance = typeof drop.distance === 'number' && Number.isFinite(drop.distance)
      ? Math.abs(drop.distance)
      : Math.hypot(num(drop.x) - px, num(drop.y) - py);
    if (distance > radius) { skipped.push({ dropId, reason: 'out_of_range', distance }); continue; }
    processed.add(dropId);
    collected.push(drop);
  }
  const lootedDropIds = collected.length
    ? [...s.lootedDropIds, ...collected.map((d) => String(d.dropId))]
    : s.lootedDropIds;
  return { state: { ...s, lootedDropIds }, collected, skipped, radius };
}
