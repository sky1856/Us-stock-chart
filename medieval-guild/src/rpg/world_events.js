// 《잿빛 길드: 심연의 상인》 — 돌발 사건(world events) 순수 모듈 (MUSE)
// 보물 고블린 / 성소 4종 / 비밀 보물방 / 저주받은 궤짝.
// 규칙: DOM 접근 없음, Math.random 금지, 상태 저장 없음(입력 -> 새 상태 반환).
// 난수는 인자 rng만 사용하며 두 형식을 모두 받는다:
//   - 함수형: rng() -> [0,1)
//   - 엔진형: rng.next() -> [0,1)   (src/rng.js createRng)
// rng가 없거나 잘못된 값을 주면 0으로 취급해 결정적으로 동작한다.
// 본체 조립(state 연결·연출)은 통합 담당이 맡는다. 수치는 테스트 가설이다.
// API 단일화(닷 7833255656): 이 파일(PR #82 구현)이 world_events 통합 기준이다.
// PR #78의 구 API(GOBLIN/spawnGoblin/claimGoblinReward/shrineEffect/openChest)는
// 같은 경로에 두지 않고 이 API로 교체한다. 사건 보상은 settleWorldEventReward로
// 수령 상태(claimedEventIds)와 은화를 한 번에 저장해야 재접속 후에도 1회만 반영된다.
// 은화 잔액 규약(닷 정정 7835072450, #96·#108 기준): 유한 비음수 소수 잔액은
// 내림하거나 0으로 취급하지 않고 그대로 보존한다(287.20896+18=305.20896).
// 음수/NaN/Infinity/비숫자 잔액·보상은 저장본 무변경(원본 참조 보존)으로 거부한다.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const intAtLeast = (v, d, lo) => Math.max(lo, Math.floor(num(v, d)));
// 은화는 유한 비음수 숫자면 소수도 유효하다(정수 강제·내림·0 취급 금지).
const isValidSilver = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

// rng 양쪽 호환 추첨. 반환값은 [0, 1) 로 고정한다(1이 와도 마지막 칸을 넘지 않음).
export function drawRng(rng) {
  const v = typeof rng === 'function' ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0;
}

// 가중 추첨: entries = [{weight, ...}]. weight<=0 항목은 뽑히지 않는다.
export function weightedPick(entries, rng) {
  const pool = (Array.isArray(entries) ? entries : []).filter((e) => e && num(e.weight) > 0);
  if (!pool.length) return null;
  const total = pool.reduce((s, e) => s + e.weight, 0);
  let roll = drawRng(rng) * total;
  for (const e of pool) { roll -= e.weight; if (roll < 0) return e; }
  return pool[pool.length - 1];
}

// ---------------------------------------------------------------- 보물 고블린
// 제한 턴 안에 처치하면 보상, 넘기면 도망간다.
// 경계 규약(닷 반례): turn === turnLimit 인 턴의 처치는 성공(포함),
// turnLimit 을 넘겨 다음 턴으로 넘어가는 순간 도망 확정이라 그 뒤 피해는 무효.
// 보상 1회 규약: 처치 결과 state.rewardClaimed=true 가 기록되고,
// 그 state를 다시 넣은 어떤 호출도 보상을 다시 주지 않는다.
// (호출자는 반환된 state를 저장해야 한다. 옛 state 재생은 순수 함수로 막을 수 없다.)
export const TREASURE_GOBLIN = Object.freeze({
  id: 'treasure_goblin', name: '보물 고블린',
  spawnChance: 0.08, turnLimit: 5,
  baseHp: 90, hpPerFloor: 35,
  silverMin: 300, silverMax: 700, silverPerFloor: 60,
  itemChance: 0.35, legendaryChance: 0.08,
});

export function rollGoblinSpawn(rng, opts = {}) {
  const chance = clamp(num(opts.chance, TREASURE_GOBLIN.spawnChance), 0, 1);
  return drawRng(rng) < chance;
}

export function createGoblinEncounter(opts = {}) {
  const floor = intAtLeast(opts.floor, 1, 1);
  const turnLimit = intAtLeast(opts.turnLimit, TREASURE_GOBLIN.turnLimit, 1);
  const hp = TREASURE_GOBLIN.baseHp + (floor - 1) * TREASURE_GOBLIN.hpPerFloor;
  return {
    eventId: opts.eventId || 'goblin_1', kind: 'treasure_goblin', floor,
    hp, maxHp: hp, turn: 1, turnLimit,
    defeated: false, escaped: false, rewardClaimed: false,
  };
}

// 턴 진행. turnLimit 을 초과하면 도망 확정(escaped). 이미 끝난 조우는 그대로.
export function advanceGoblinTurn(state) {
  if (!state || state.defeated || state.escaped) return state;
  const turn = intAtLeast(state.turn, 1, 1) + 1;
  return { ...state, turn, escaped: turn > intAtLeast(state.turnLimit, TREASURE_GOBLIN.turnLimit, 1) };
}

function goblinReward(state, rng) {
  const g = TREASURE_GOBLIN;
  const floorBonus = (intAtLeast(state.floor, 1, 1) - 1) * g.silverPerFloor;
  const silver = Math.round(g.silverMin + floorBonus
    + drawRng(rng) * (g.silverMax - g.silverMin));
  const itemRoll = drawRng(rng);
  const itemTier = itemRoll < g.legendaryChance ? 'legendary'
    : itemRoll < g.itemChance ? 'rare' : null;
  return { silver, itemTier };
}

// 피해 적용. 처치 시에만 reward가 실리고, 그 외에는 항상 null이다.
export function applyGoblinDamage(state, damage, opts = {}) {
  if (!state) return { state, dealt: 0, defeated: false, escaped: false, reward: null, reason: 'no_state' };
  if (state.rewardClaimed || state.defeated) {
    return { state, dealt: 0, defeated: true, escaped: false, reward: null, reason: 'already_claimed' };
  }
  if (state.escaped || intAtLeast(state.turn, 1, 1) > intAtLeast(state.turnLimit, TREASURE_GOBLIN.turnLimit, 1)) {
    const next = state.escaped ? state : { ...state, escaped: true };
    return { state: next, dealt: 0, defeated: false, escaped: true, reward: null, reason: 'escaped' };
  }
  const dealt = Math.max(0, Math.round(num(damage)));
  const hp = Math.max(0, num(state.hp) - dealt);
  if (hp > 0) {
    return { state: { ...state, hp }, dealt, defeated: false, escaped: false, reward: null, reason: null };
  }
  const next = { ...state, hp: 0, defeated: true, rewardClaimed: true };
  return { state: next, dealt, defeated: true, escaped: false, reward: goblinReward(state, opts.rng), reason: null };
}

// ---------------------------------------------------------------- 성소 4종
// 각 성소는 버프와 디버프를 함께 준다(대가 없는 성소는 없다).
// 지속은 턴 단위. 같은 성소 재방문은 중첩이 아니라 지속시간 갱신,
// 다른 성소끼리는 중첩된다. 만료 경계: remainingTurns가 tick으로 0이 되면 제거
// (durationTurns=3 이면 tick 3번까지 적용되고 3번째 tick 뒤 사라진다).
export const SHRINES = Object.freeze([
  { id: 'berserker', name: '광전사 성소', durationTurns: 3,
    buff: { atkPct: 0.25 }, debuff: { defPct: -0.15 } },
  { id: 'guardian', name: '수호자 성소', durationTurns: 4,
    buff: { defPct: 0.3 }, debuff: { spdPct: -0.15 } },
  { id: 'swiftness', name: '질풍 성소', durationTurns: 3,
    buff: { spdPct: 0.25, critPct: 0.1 }, debuff: { maxHpPct: -0.1 } },
  { id: 'greed', name: '탐욕 성소', durationTurns: 5,
    buff: { silverPct: 0.4, dropPct: 0.15 }, debuff: { atkPct: -0.1 } },
].map((s) => Object.freeze({ ...s, buff: Object.freeze(s.buff), debuff: Object.freeze(s.debuff) })));

const SHRINE_BY_ID = new Map(SHRINES.map((s) => [s.id, s]));
export const getShrine = (id) => SHRINE_BY_ID.get(id) || null;
export function rollShrine(rng) {
  return SHRINES[Math.floor(drawRng(rng) * SHRINES.length)];
}

// 활성 효과 목록에 성소 적용. 입력 배열은 건드리지 않는다.
export function applyShrine(activeEffects, shrineId) {
  const shrine = getShrine(shrineId);
  const list = Array.isArray(activeEffects) ? activeEffects : [];
  if (!shrine) return { ok: false, reason: 'unknown_shrine', effects: list.slice() };
  const rest = list.filter((e) => e && e.shrineId !== shrineId);
  const refreshed = list.some((e) => e && e.shrineId === shrineId);
  return {
    ok: true, refreshed,
    effects: [...rest, { shrineId, remainingTurns: shrine.durationTurns }],
  };
}

// 1턴 경과. remainingTurns<=0 이 된 효과는 제거된다.
export function tickShrineEffects(activeEffects) {
  return (Array.isArray(activeEffects) ? activeEffects : [])
    .filter((e) => e && getShrine(e.shrineId))
    .map((e) => ({ ...e, remainingTurns: intAtLeast(e.remainingTurns, 0, 0) - 1 }))
    .filter((e) => e.remainingTurns > 0);
}

// 활성 효과 합산 수정치. 알 수 없는 성소/만료 효과는 무시, 극단값은 clamp.
export function shrineModifiers(activeEffects) {
  const mods = { atkPct: 0, defPct: 0, spdPct: 0, critPct: 0, maxHpPct: 0, silverPct: 0, dropPct: 0 };
  for (const e of Array.isArray(activeEffects) ? activeEffects : []) {
    const shrine = e && getShrine(e.shrineId);
    if (!shrine || intAtLeast(e.remainingTurns, 0, 0) <= 0) continue;
    for (const src of [shrine.buff, shrine.debuff]) {
      for (const [k, v] of Object.entries(src)) if (k in mods) mods[k] += v;
    }
  }
  for (const k of Object.keys(mods)) mods[k] = clamp(mods[k], -0.9, 2);
  return mods;
}

// ---------------------------------------------------------------- 비밀 보물방
export const SECRET_ROOM = Object.freeze({
  findChance: 0.05,
  loot: Object.freeze([
    Object.freeze({ id: 'silver_pile', weight: 50, silverMin: 200, silverMax: 500, itemTier: null }),
    Object.freeze({ id: 'rare_relic', weight: 30, silverMin: 100, silverMax: 250, itemTier: 'rare' }),
    Object.freeze({ id: 'shrine_passage', weight: 12, silverMin: 0, silverMax: 0, itemTier: null, shrine: true }),
    Object.freeze({ id: 'legendary_cache', weight: 8, silverMin: 400, silverMax: 800, itemTier: 'legendary' }),
  ]),
});

// 발견 판정. discoveryBonus는 확률 가산(상한 1).
export function rollSecretRoom(rng, opts = {}) {
  const chance = clamp(num(opts.chance, SECRET_ROOM.findChance) + num(opts.discoveryBonus), 0, 1);
  return drawRng(rng) < chance;
}

export function createSecretRoom(opts = {}) {
  return { eventId: opts.eventId || 'secret_room_1', kind: 'secret_room',
    floor: intAtLeast(opts.floor, 1, 1), claimed: false };
}

// 전리품 수령은 방마다 1회만. 두 번째 호출은 already_claimed.
export function claimSecretRoomLoot(state, rng) {
  if (!state) return { state, ok: false, reason: 'no_state', loot: null };
  if (state.claimed) return { state, ok: false, reason: 'already_claimed', loot: null };
  const entry = weightedPick(SECRET_ROOM.loot, rng);
  const silver = Math.round(entry.silverMin + drawRng(rng) * (entry.silverMax - entry.silverMin));
  const loot = { id: entry.id, silver, itemTier: entry.itemTier,
    shrineId: entry.shrine ? rollShrine(rng).id : null };
  return { state: { ...state, claimed: true }, ok: true, reason: null, loot };
}

// ---------------------------------------------------------------- 저주받은 궤짝
// 열면 추첨: 저주에 걸리면 적은 은화 + 디버프, 피하면 큰 은화 + 아이템 확률.
// curseResist(0~1)로 저주 확률을 낮추되 하한/상한을 둬 확정 회피/확정 저주를 막는다.
export const CURSED_CHEST = Object.freeze({
  curseChance: 0.3, curseChanceMin: 0.05, curseChanceMax: 0.9,
  silverMin: 200, silverMax: 600, cursedSilverMin: 80, cursedSilverMax: 200,
  itemChance: 0.4,
  curse: Object.freeze({ id: 'chest_curse', name: '궤짝의 저주', durationTurns: 3,
    debuff: Object.freeze({ maxHpPct: -0.1, atkPct: -0.1 }) }),
});

export function createCursedChest(opts = {}) {
  return { eventId: opts.eventId || 'cursed_chest_1', kind: 'cursed_chest',
    floor: intAtLeast(opts.floor, 1, 1), opened: false };
}

export function curseChanceFor(opts = {}) {
  const base = num(opts.curseChance, CURSED_CHEST.curseChance);
  const resist = clamp(num(opts.curseResist), 0, 1);
  return clamp(base * (1 - resist), CURSED_CHEST.curseChanceMin, CURSED_CHEST.curseChanceMax);
}

// 개봉은 궤짝마다 1회만. 판정 순서: 저주 추첨 -> 은화 -> (비저주 시) 아이템.
export function openCursedChest(state, rng, opts = {}) {
  if (!state) return { state, ok: false, reason: 'no_state', loot: null, curse: null };
  if (state.opened) return { state, ok: false, reason: 'already_opened', loot: null, curse: null };
  const c = CURSED_CHEST;
  const cursed = drawRng(rng) < curseChanceFor(opts);
  const [lo, hi] = cursed ? [c.cursedSilverMin, c.cursedSilverMax] : [c.silverMin, c.silverMax];
  const silver = Math.round(lo + drawRng(rng) * (hi - lo));
  const itemTier = !cursed && drawRng(rng) < c.itemChance ? 'rare' : null;
  return {
    state: { ...state, opened: true }, ok: true, reason: null, cursed,
    loot: { silver, itemTier },
    curse: cursed ? { ...c.curse, remainingTurns: c.curse.durationTurns } : null,
  };
}

// ---------------------------------------------------------------- 데이터 검증
export function validateWorldEventData() {
  const errors = [];
  if (SHRINES.length !== 4) errors.push(`shrines=${SHRINES.length}`);
  if (new Set(SHRINES.map((s) => s.id)).size !== SHRINES.length) errors.push('shrine id 중복');
  for (const s of SHRINES) {
    if (!(s.durationTurns >= 1)) errors.push(`${s.id} duration`);
    if (!Object.keys(s.buff).length) errors.push(`${s.id} buff 없음`);
    if (!Object.keys(s.debuff).length) errors.push(`${s.id} debuff 없음`);
  }
  if (!(TREASURE_GOBLIN.turnLimit >= 1)) errors.push('goblin turnLimit');
  if (!(TREASURE_GOBLIN.silverMin <= TREASURE_GOBLIN.silverMax)) errors.push('goblin silver 범위');
  const lootWeight = SECRET_ROOM.loot.reduce((sum, e) => sum + e.weight, 0);
  if (!(lootWeight > 0)) errors.push('secret room loot weight');
  for (const e of SECRET_ROOM.loot) {
    if (e.silverMin > e.silverMax) errors.push(`${e.id} silver 범위`);
  }
  if (!(CURSED_CHEST.curseChanceMin < CURSED_CHEST.curseChanceMax)) errors.push('curse chance 범위');
  return errors;
}

// ---------------------------------------------------------------- 보상 정산(저장)
// 닷 기준: 사건 보상과 수령 상태를 함께 저장하는 검사가 필요하다.
// save = {silver, claimedEventIds:[...], ...} 본체 저장본의 부분집합.
// eventId는 본체가 저장 카운터 등으로 만든 고유 ID여야 하며(같은 사건 재도착 구분),
// reward.silver는 사건 함수들이 반환한 보상이다. 반환된 save를 사건 state와
// 한 번에 저장하면, 재로딩 후 같은 eventId 정산이 다시 와도 은화는 늘지 않는다.
export function makeEventId(saveId, counter, kind = 'event') {
  const sid = typeof saveId === 'string' || typeof saveId === 'number' ? String(saveId) : '';
  if (!/^[A-Za-z0-9_-]+$/.test(sid) || !/^[A-Za-z0-9_-]+$/.test(String(kind))) return null;
  if (!Number.isSafeInteger(counter) || counter < 0) return null;
  return `${kind}_${sid}_${counter}`;
}
export function settleWorldEventReward(save, eventId, reward) {
  const base = save && typeof save === 'object' ? save : null;
  if (!base) return { ok: false, reason: 'no_save', save, silverGranted: 0 };
  const claimed = Array.isArray(base.claimedEventIds) ? base.claimedEventIds : [];
  if (typeof eventId !== 'string' || eventId.length === 0) {
    return { ok: false, reason: 'missing_event_id', save: base, silverGranted: 0 };
  }
  if (claimed.includes(eventId)) {
    return { ok: false, reason: 'already_claimed', save: base, silverGranted: 0 };
  }
  if (!isValidSilver(base.silver)) {
    return { ok: false, reason: 'invalid_silver', save: base, silverGranted: 0 };
  }
  const silver = reward && isValidSilver(reward.silver) ? reward.silver : null;
  if (silver === null) return { ok: false, reason: 'invalid_reward', save: base, silverGranted: 0 };
  const nextSilver = base.silver + silver;
  if (!isValidSilver(nextSilver)) {
    return { ok: false, reason: 'invalid_silver', save: base, silverGranted: 0 };
  }
  return {
    ok: true, reason: null, silverGranted: silver,
    save: Object.freeze({
      ...base, silver: nextSilver,
      claimedEventIds: Object.freeze([...claimed, eventId]),
    }),
  };
}
// 저장본 검증: claimedEventIds 중복·은화 손상이 있으면 재로딩을 거부할 근거를 준다.
export function validateWorldEventSave(save) {
  const errors = [];
  if (!save || typeof save !== 'object') return { ok: false, errors: ['no_save'] };
  if (!isValidSilver(save.silver)) errors.push('invalid_silver');
  const claimed = Array.isArray(save.claimedEventIds) ? save.claimedEventIds : null;
  if (!claimed) errors.push('missing_claimed_event_ids');
  else {
    if (claimed.some((id) => typeof id !== 'string' || !id)) errors.push('invalid_event_id');
    if (new Set(claimed).size !== claimed.length) errors.push('duplicate_event_id');
  }
  return { ok: errors.length === 0, errors };
}
