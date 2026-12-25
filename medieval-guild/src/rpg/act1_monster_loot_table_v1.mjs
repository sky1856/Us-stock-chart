// act1_monster_loot_table_v1.mjs — Act1 몬스터 루트 테이블 (순수 로직, 렌더/저장/네트워크 없음)
// 계약:
// - fail-closed: 어떤 입력에도 throw 하지 않고 { ok:false } 로 닫힌다.
// - 원본 변형 0: input/state 를 절대 수정하지 않고 새 state 를 반환한다.
// - 결정론: 무작위 API 미사용. 시드 기반 mulberry32 로만 굴린다.
//   같은 seed + 같은 처치 순서 = 같은 결과. 굴림 소비 순서는 고정이다:
//   골드 1회 -> 드롭 항목마다 (확률 1회 + 수량 1회, 미당첨이어도 수량 굴림 소비).
// - 멱등: 같은 killId + 같은 monsterId 재호출은 duplicate:true, 루트 재지급 없음,
//   카운트/RNG 불변. 같은 killId 에 다른 monsterId 면 kill_monster_mismatch 로
//   닫힌다(재지급 0, 커밋 0) — 조용히 duplicate 로 뭉개지 않는다.
// - pity 최소 보장: 20마리 블록마다 철(iron) 8 / 가죽(leather) 4 /
//   골드 150 이상을 보장한다. 블록 내 누적(기본 루트 합)이 최소치에 못 미치면
//   20번째 처치 루트에 부족분만 보충(top-up)하고 블록을 리셋한다.
//   이미 최소치를 넘긴 블록은 보충 0 으로 리셋된다(보장 충족).
// - 재료 id 통일: forge 와 같은 iron / leather 를 쓴다. 구 id 는 쓰지 않으며
//   구버전(stateVersion 1) 저장은 마이그레이션 없이 무효로 닫힌다(본편 미배선,
//   실저장 없음). 변환이 필요하면 배선 쪽이 명시적으로 정한다.
// - 잘못된 저장 보호: state 가 없거나(null/undefined) 무효면 freshState 로
//   대체하지 않는다. ok:false + state:null 을 반환하므로 호출자가 반환값을
//   저장해도 진행도가 조용히 초기화되지 않는다. 첫 상태는 createLootState 로
//   명시적으로 만든다. input 만 무효하고 state 가 유효하면 state 는 검증된
//   복사본 그대로(불변) 반환된다.
// - descriptor snapshot: input/state/totals/seenKillIds 는 own data descriptor
//   만 읽는다. accessor(getter) descriptor 가 하나라도 있으면 getter 를 단
//   한 번도 호출하지 않고 무효로 닫힌다. 비열거/심볼/미지 키도 무효다.
// - 변조 대조(replay): state v3 는 처치 순서 killOrder 를 보관한다.
//   검증 시 seed 부터 killOrder 순서로 전 처치를 재생해 rngState,
//   windowKills, windowTotals, lifetimeTotals(누적 골드 포함)가 정확히
//   일치하는지 대조한다. rngState/누적 골드 단독 변조, 순서 교체,
//   몬스터 교체는 전부 invalid_state 로 닫힌다. (구 v2 저장은 본편
//   미배선이라 마이그레이션 없이 무효다.)
// - 공통 eventKey 규격: killId 는 #741 eventId 와 같은 규격이다.
//   영숫자 시작, 영숫자·_·:·- 허용, 최대 80자 (예: 'battle:1').
// - 반환 동결: state/loot/pity 등 모든 반환값은 deep-frozen 이다.
// - 상한 커밋전 검사: 골드/철/가죽 lifetime·window 누적, totalKills,
//   seenKillIds 크기가 상한을 넘는 처치는 커밋 전에 cap_exceeded 로 닫힌다
//   (루트 지급 0, state 불변). 상한을 넘긴 state 를 만들어 다음 호출에서
//   무효화되는 일은 없다. seenKillIds 상한(50000)에 닿으면 새 처치는
//   닫히고 duplicate 조회만 가능하다 — 배선 시 그 전에 epoch/보관 정책 필요.

export const EVENT_KEY_MAX_LENGTH = 80;
const EVENT_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9_:\-]{0,79}$/;
export function isValidEventKey(value) {
  return typeof value === 'string' && EVENT_KEY_RE.test(value)
    && value !== '__proto__' && value !== 'constructor' && value !== 'prototype';
}
const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_SEEN_KILLS = 50000;
const MAX_TOTAL = 1000000000;
const STATE_VERSION = 3;

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

// pity 최소 보장 명세 (20마리 블록 단위)
export const PITY = deepFreeze({
  windowKills: 20,
  minimums: { iron: 8, leather: 4, gold: 150 },
});

// 몬스터 4종 루트 테이블.
// gold: [min, max] 균등 정수. drops: 항목마다 chance 확률로 qty [min,max] 균등 정수.
export const MONSTER_DEFS = deepFreeze([
  {
    id: 'wild_dog', nameKo: '들개', tier: 'normal',
    gold: [3, 8],
    drops: [
      { id: 'leather', chance: 0.45, qty: [1, 1] },
      { id: 'iron', chance: 0.10, qty: [1, 1] },
      { id: 'beast_fang', chance: 0.15, qty: [1, 1] },
    ],
  },
  {
    id: 'ash_slime', nameKo: '잿빛 슬라임', tier: 'normal',
    gold: [2, 6],
    drops: [
      { id: 'iron', chance: 0.35, qty: [1, 1] },
      { id: 'ash_gel', chance: 0.40, qty: [1, 1] },
      { id: 'leather', chance: 0.05, qty: [1, 1] },
    ],
  },
  {
    id: 'field_bandit', nameKo: '들판 도적', tier: 'normal',
    gold: [8, 18],
    drops: [
      { id: 'iron', chance: 0.30, qty: [1, 2] },
      { id: 'leather', chance: 0.25, qty: [1, 1] },
    ],
  },
  {
    id: 'enemy_scout_captain_small', nameKo: '소형 적 정찰대장', tier: 'elite',
    gold: [35, 60],
    drops: [
      { id: 'iron', chance: 1.0, qty: [2, 3] },
      { id: 'leather', chance: 1.0, qty: [1, 2] },
      { id: 'scout_badge', chance: 0.50, qty: [1, 1] },
    ],
  },
]);

const MONSTER_BY_ID = new Map(MONSTER_DEFS.map((d) => [d.id, d]));

export const BLOCK_META = deepFreeze({
  id: 'act1_monster_loot_table_v1',
  version: '2.1.0',
  kind: 'pure-logic',
  deterministic: true,
  failClosed: true,
  mutatesInput: false,
  rng: 'mulberry32',
  monsterIds: MONSTER_DEFS.map((d) => d.id),
  monsterCount: MONSTER_DEFS.length,
  pity: { windowKills: PITY.windowKills, minimums: { ...PITY.minimums } },
  stateVersion: STATE_VERSION,
  caps: { maxTotal: MAX_TOTAL, maxSeenKills: MAX_SEEN_KILLS },
  eventKey: 'alnum_start_[A-Za-z0-9_:-]_max80',
  reconciliation: 'seed_killOrder_replay_rngState_window_lifetime_exact',
});

export function listMonsterIds() {
  return deepFreeze(MONSTER_DEFS.map((d) => d.id));
}

export function getMonsterDef(monsterId) {
  try {
    if (typeof monsterId !== 'string' || DANGEROUS.has(monsterId)) return null;
    return MONSTER_BY_ID.get(monsterId) ?? null;
  } catch { return null; }
}

// 기대값(밸런스 검수용): 골드 EV + 재료별 EV. pity 보충은 제외한 기본 루트 기준.
export function expectedLoot(monsterId) {
  try {
    const def = getMonsterDef(monsterId);
    if (!def) return null;
    const materials = {};
    for (const drop of def.drops) {
      materials[drop.id] = drop.chance * ((drop.qty[0] + drop.qty[1]) / 2);
    }
    return deepFreeze({ monsterId: def.id, gold: (def.gold[0] + def.gold[1]) / 2, materials });
  } catch { return null; }
}

// ---------- 결정론 RNG (mulberry32) ----------

function hashSeedString(s) {
  // FNV-1a 32bit
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// seed: uint32 정수(0..4294967295) 또는 1..128자 문자열. 범위 밖 정수는
// >>>0 으로 감싸지 않고 무효다(서로 다른 seed 가 같은 값으로 충돌 방지).
function normalizeSeed(raw) {
  if (Number.isInteger(raw) && raw >= 0 && raw <= 0xffffffff) return raw >>> 0;
  if (typeof raw === 'string' && raw.length >= 1 && raw.length <= 128) {
    return hashSeedString(raw);
  }
  return null;
}

function nextRandom(rngState) {
  const t = (rngState + 0x6d2b79f5) >>> 0;
  let r = t;
  r = Math.imul(r ^ (r >>> 15), r | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  const value = ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  return { state: t, value };
}

function rollInt(rngState, min, max) {
  const next = nextRandom(rngState);
  return { state: next.state, value: min + Math.floor(next.value * (max - min + 1)) };
}

// 기본 루트 1회 굴림. 반환 materials 는 테이블 순서, qty 0 항목은 제외.
function rollBaseLoot(def, rngState) {
  let state = rngState >>> 0;
  const goldRoll = rollInt(state, def.gold[0], def.gold[1]);
  state = goldRoll.state;
  const materials = [];
  for (const drop of def.drops) {
    const chanceRoll = nextRandom(state);
    state = chanceRoll.state;
    const qtyRoll = rollInt(state, drop.qty[0], drop.qty[1]);
    state = qtyRoll.state;
    if (chanceRoll.value < drop.chance && qtyRoll.value > 0) {
      materials.push({ id: drop.id, qty: qtyRoll.value });
    }
  }
  return { gold: goldRoll.value, materials, rngState: state };
}

function materialQty(materials, id) {
  let sum = 0;
  for (const m of materials) if (m.id === id) sum += m.qty;
  return sum;
}

function addMaterial(materials, id, qty) {
  if (qty <= 0) return;
  const found = materials.find((m) => m.id === id);
  if (found) found.qty += qty;
  else materials.push({ id, qty });
}

function emptyLoot() {
  return { gold: 0, materials: [] };
}

// ---------- descriptor snapshot (getter 호출 0) ----------

function isPlainish(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// own 열거 가능 data descriptor 만 스냅샷한다. accessor/비열거/심볼 키가
// 있으면 getter 를 호출하지 않고 null. allowedKeys 가 있으면 미지 키도 null,
// requiredKeys 가 있으면 누락도 null. 반환은 null-prototype 객체.
function snapshotObject(raw, allowedKeys = null, requiredKeys = null) {
  if (!isPlainish(raw)) return null;
  if (Object.getOwnPropertySymbols(raw).length > 0) return null;
  const descriptors = Object.getOwnPropertyDescriptors(raw);
  const out = Object.create(null);
  for (const key of Object.keys(descriptors)) {
    if (allowedKeys && !allowedKeys.has(key)) return null;
    const desc = descriptors[key];
    if (!desc.enumerable || !('value' in desc)) return null;
    out[key] = desc.value;
  }
  if (requiredKeys) {
    for (const key of requiredKeys) {
      if (!Object.prototype.hasOwnProperty.call(out, key)) return null;
    }
  }
  return out;
}

// 배열도 descriptor snapshot: accessor/홀/비열거/심볼/추가 키는 getter
// 호출 없이 null.
function snapshotArray(raw, maxLen) {
  try {
    if (!Array.isArray(raw) || Object.getPrototypeOf(raw) !== Array.prototype) return null;
    if (Object.getOwnPropertySymbols(raw).length > 0) return null;
    const descriptors = Object.getOwnPropertyDescriptors(raw);
    const lenDesc = descriptors.length;
    if (!lenDesc || !('value' in lenDesc)) return null;
    const len = lenDesc.value;
    if (!Number.isInteger(len) || len < 0 || len > maxLen) return null;
    const out = [];
    for (const key of Object.keys(descriptors)) {
      if (key === 'length') continue;
      if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= len) return null;
      const desc = descriptors[key];
      if (!desc.enumerable || !('value' in desc)) return null;
      out[Number(key)] = desc.value;
    }
    if (out.length !== len) return null;
    for (let i = 0; i < len; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(out, i)) return null;
    }
    return out;
  } catch { return null; }
}

// ---------- 상태 ----------

function freshState(seedUint) {
  return {
    version: STATE_VERSION,
    seed: seedUint,
    rngState: seedUint,
    totalKills: 0,
    windowKills: 0,
    windowTotals: { iron: 0, leather: 0, gold: 0 },
    lifetimeTotals: { iron: 0, leather: 0, gold: 0 },
    seenKillIds: {},
    killOrder: [],
  };
}

// 유효하지 않은 seed 면 null (호출자가 명시적으로 처리해야 한다).
export function createLootState(seed = 1) {
  try {
    const seedUint = normalizeSeed(seed);
    if (seedUint === null) return null;
    return deepFreeze(freshState(seedUint));
  } catch { return null; }
}

function isUint32(v) {
  return Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
}

function isBoundedCount(v) {
  return Number.isInteger(v) && v >= 0 && v <= MAX_TOTAL;
}

const TOTALS_KEYS = new Set(['iron', 'leather', 'gold']);

function sanitizeTotals(raw) {
  const snap = snapshotObject(raw, TOTALS_KEYS, TOTALS_KEYS);
  if (!snap) return null;
  if (!isBoundedCount(snap.iron) || !isBoundedCount(snap.leather)
    || !isBoundedCount(snap.gold)) return null;
  return { iron: snap.iron, leather: snap.leather, gold: snap.gold };
}

const STATE_KEYS = new Set([
  'version', 'seed', 'rngState', 'totalKills', 'windowKills',
  'windowTotals', 'lifetimeTotals', 'seenKillIds', 'killOrder',
]);

// 외부 state 를 검증해 새 객체로 복사한다. 이상하면 null (fail-closed).
// null/undefined 도 null 이다 — freshState 로 대체하지 않는다.
// 무효한 seenKillIds 항목은 버리지 않고 state 전체를 무효화한다(버리면
// 같은 killId 재지급이 가능해진다). 도달 불가능한 조합(카운트/누적 불일치)도
// 손상/변조로 보고 무효화한다.
function sanitizeState(raw) {
  const snap = snapshotObject(raw, STATE_KEYS, STATE_KEYS);
  if (!snap) return null;
  if (snap.version !== STATE_VERSION) return null;
  if (!isUint32(snap.seed) || !isUint32(snap.rngState)) return null;
  if (!isBoundedCount(snap.totalKills)) return null;
  if (!Number.isInteger(snap.windowKills) || snap.windowKills < 0
    || snap.windowKills >= PITY.windowKills) return null;
  const windowTotals = sanitizeTotals(snap.windowTotals);
  const lifetimeTotals = sanitizeTotals(snap.lifetimeTotals);
  if (!windowTotals || !lifetimeTotals) return null;

  const seenSnap = snapshotObject(snap.seenKillIds);
  if (!seenSnap) return null;
  const seenKeys = Object.keys(seenSnap);
  if (seenKeys.length > MAX_SEEN_KILLS) return null;
  const seenKillIds = {};
  for (const key of seenKeys) {
    if (!isValidEventKey(key)) return null;
    const monsterId = seenSnap[key];
    if (typeof monsterId !== 'string' || !MONSTER_BY_ID.has(monsterId)) return null;
    seenKillIds[key] = monsterId;
  }

  // killOrder: seenKillIds 와 정확히 같은 집합을 처치 순서로 보관한다.
  const killOrder = snapshotArray(snap.killOrder, MAX_SEEN_KILLS);
  if (!killOrder) return null;
  if (seenKeys.length !== snap.totalKills || killOrder.length !== snap.totalKills) return null;
  const orderedSeen = new Set();
  for (const killId of killOrder) {
    if (!isValidEventKey(killId) || orderedSeen.has(killId)
      || !Object.prototype.hasOwnProperty.call(seenKillIds, killId)) return null;
    orderedSeen.add(killId);
  }

  // 변조 대조: seed 부터 전 처치를 재생해 rngState/window/lifetime
  // 누적이 정확히 일치해야 한다. 범위 안의 +1 변조도 여기서 걸린다.
  let rngState = snap.seed;
  let replayWindowKills = 0;
  const replayWindow = { iron: 0, leather: 0, gold: 0 };
  const replayLifetime = { iron: 0, leather: 0, gold: 0 };
  for (const killId of killOrder) {
    const def = MONSTER_BY_ID.get(seenKillIds[killId]);
    const rolled = rollBaseLoot(def, rngState);
    rngState = rolled.rngState;
    const loot = {
      gold: rolled.gold,
      materials: rolled.materials.map((m) => ({ id: m.id, qty: m.qty })),
    };
    replayWindow.iron += materialQty(loot.materials, 'iron');
    replayWindow.leather += materialQty(loot.materials, 'leather');
    replayWindow.gold += loot.gold;
    replayWindowKills += 1;
    if (replayWindowKills >= PITY.windowKills) {
      addMaterial(loot.materials, 'iron',
        Math.max(0, PITY.minimums.iron - replayWindow.iron));
      addMaterial(loot.materials, 'leather',
        Math.max(0, PITY.minimums.leather - replayWindow.leather));
      loot.gold += Math.max(0, PITY.minimums.gold - replayWindow.gold);
      replayWindow.iron = 0;
      replayWindow.leather = 0;
      replayWindow.gold = 0;
      replayWindowKills = 0;
    }
    replayLifetime.iron += materialQty(loot.materials, 'iron');
    replayLifetime.leather += materialQty(loot.materials, 'leather');
    replayLifetime.gold += loot.gold;
  }
  if (rngState !== snap.rngState || replayWindowKills !== snap.windowKills
    || replayWindow.iron !== windowTotals.iron
    || replayWindow.leather !== windowTotals.leather
    || replayWindow.gold !== windowTotals.gold
    || replayLifetime.iron !== lifetimeTotals.iron
    || replayLifetime.leather !== lifetimeTotals.leather
    || replayLifetime.gold !== lifetimeTotals.gold) return null;

  return {
    version: STATE_VERSION,
    seed: snap.seed,
    rngState: snap.rngState,
    totalKills: snap.totalKills,
    windowKills: snap.windowKills,
    windowTotals,
    lifetimeTotals,
    seenKillIds,
    killOrder: [...killOrder],
  };
}

const INPUT_KEYS = new Set(['monsterId', 'killId']);

function normalizeInput(raw) {
  const snap = snapshotObject(raw, INPUT_KEYS, INPUT_KEYS);
  if (!snap) return null;
  if (typeof snap.monsterId !== 'string' || !MONSTER_BY_ID.has(snap.monsterId)) return null;
  if (!isValidEventKey(snap.killId)) return null;
  return { monsterId: snap.monsterId, killId: snap.killId };
}

function pityInfo(before, after, completedWindow, topUp) {
  return {
    windowKills: PITY.windowKills,
    minimums: { ...PITY.minimums },
    windowKillsBefore: before.windowKills,
    windowKillsAfter: after.windowKills,
    windowTotalsBefore: { ...before.windowTotals },
    windowTotalsAfter: { ...after.windowTotals },
    completedWindow,
    topUp: { ...topUp },
    topUpApplied: topUp.iron > 0 || topUp.leather > 0 || topUp.gold > 0,
  };
}

const ROLL_KEYS = new Set(['monsterId', 'seed', 'rollIndex']);

// 상태 없는 단발 굴림 (pity 미적용, 미리보기/밸런스 시뮬용).
// input: { monsterId, seed, rollIndex } — 같은 입력이면 항상 같은 결과.
function rollLootInner(input) {
  try {
    const snap = snapshotObject(input, ROLL_KEYS, new Set(['monsterId']));
    if (!snap) return { ok: false, loot: emptyLoot(), reason: 'invalid_input' };
    const seedRaw = snap.seed === undefined ? 1 : snap.seed;
    const rollIndex = snap.rollIndex === undefined ? 0 : snap.rollIndex;
    if (typeof snap.monsterId !== 'string' || !MONSTER_BY_ID.has(snap.monsterId)) {
      return { ok: false, loot: emptyLoot(), reason: 'invalid_input' };
    }
    const seedUint = normalizeSeed(seedRaw);
    if (seedUint === null) return { ok: false, loot: emptyLoot(), reason: 'invalid_input' };
    if (!Number.isInteger(rollIndex) || rollIndex < 0 || rollIndex > MAX_TOTAL) {
      return { ok: false, loot: emptyLoot(), reason: 'invalid_input' };
    }
    const derived = hashSeedString(`${seedUint}|${snap.monsterId}|${rollIndex}`);
    const rolled = rollBaseLoot(MONSTER_BY_ID.get(snap.monsterId), derived);
    return {
      ok: true,
      monsterId: snap.monsterId,
      loot: { gold: rolled.gold, materials: rolled.materials },
      pityApplied: false,
      reason: null,
    };
  } catch {
    return { ok: false, loot: emptyLoot(), reason: 'invalid_input' };
  }
}

export function rollLoot(input) {
  return deepFreeze(rollLootInner(input));
}

// 처치 1회 루트 (pity 적용). input: { monsterId, killId }
// 반환 state 를 호출자가 저장해야 pity 블록/멱등/RNG 연속성이 유지된다.
// state 가 무효면 state:null (fresh 대체 없음). 상한 초과 처치는 커밋 전에
// cap_exceeded 로 닫히고 state 는 불변 복사본이다.
function rollMonsterLootInner(input, state) {
  let clean = null;
  let phase = 'invalid_input';
  try {
    const norm = normalizeInput(input);
    phase = 'invalid_state';
    clean = sanitizeState(state);
    phase = 'invalid_input';
    if (!clean) {
      return {
        ok: false, duplicate: false, monsterId: null, loot: emptyLoot(),
        baseLoot: emptyLoot(), pity: null, state: null, reason: 'invalid_state',
      };
    }
    if (!norm) {
      return {
        ok: false, duplicate: false, monsterId: null, loot: emptyLoot(),
        baseLoot: emptyLoot(), pity: null, state: clean, reason: 'invalid_input',
      };
    }

    if (Object.prototype.hasOwnProperty.call(clean.seenKillIds, norm.killId)) {
      const storedMonsterId = clean.seenKillIds[norm.killId];
      if (storedMonsterId !== norm.monsterId) {
        return {
          ok: false, duplicate: true, monsterId: storedMonsterId,
          loot: emptyLoot(), baseLoot: emptyLoot(), pity: null,
          state: clean, reason: 'kill_monster_mismatch',
        };
      }
      return {
        ok: true, duplicate: true, monsterId: storedMonsterId,
        loot: emptyLoot(), baseLoot: emptyLoot(),
        pity: pityInfo(clean, clean, false, { iron: 0, leather: 0, gold: 0 }),
        state: clean, reason: 'duplicate_kill',
      };
    }

    const def = MONSTER_BY_ID.get(norm.monsterId);
    const rolled = rollBaseLoot(def, clean.rngState);
    const baseLoot = {
      gold: rolled.gold,
      materials: rolled.materials.map((m) => ({ id: m.id, qty: m.qty })),
    };
    const loot = {
      gold: rolled.gold,
      materials: rolled.materials.map((m) => ({ id: m.id, qty: m.qty })),
    };

    const windowTotals = {
      iron: clean.windowTotals.iron + materialQty(loot.materials, 'iron'),
      leather: clean.windowTotals.leather + materialQty(loot.materials, 'leather'),
      gold: clean.windowTotals.gold + loot.gold,
    };
    const killsInWindow = clean.windowKills + 1;
    const completedWindow = killsInWindow >= PITY.windowKills;
    const topUp = { iron: 0, leather: 0, gold: 0 };

    if (completedWindow) {
      topUp.iron = Math.max(0, PITY.minimums.iron - windowTotals.iron);
      topUp.leather = Math.max(0, PITY.minimums.leather - windowTotals.leather);
      topUp.gold = Math.max(0, PITY.minimums.gold - windowTotals.gold);
      addMaterial(loot.materials, 'iron', topUp.iron);
      addMaterial(loot.materials, 'leather', topUp.leather);
      loot.gold += topUp.gold;
    }

    const lifetimeTotals = {
      iron: clean.lifetimeTotals.iron + materialQty(loot.materials, 'iron'),
      leather: clean.lifetimeTotals.leather + materialQty(loot.materials, 'leather'),
      gold: clean.lifetimeTotals.gold + loot.gold,
    };

    // 커밋전 상한 검사: pity 보충까지 반영한 최종값 기준. 하나라도 넘으면
    // 루트 지급 없이 닫고 state 를 그대로 둔다(다음 호출 무효화 방지).
    const seenCount = Object.keys(clean.seenKillIds).length;
    if (clean.totalKills + 1 > MAX_TOTAL
      || seenCount + 1 > MAX_SEEN_KILLS
      || windowTotals.iron > MAX_TOTAL
      || windowTotals.leather > MAX_TOTAL
      || windowTotals.gold > MAX_TOTAL
      || lifetimeTotals.iron > MAX_TOTAL
      || lifetimeTotals.leather > MAX_TOTAL
      || lifetimeTotals.gold > MAX_TOTAL) {
      return {
        ok: false, duplicate: false, monsterId: norm.monsterId,
        loot: emptyLoot(), baseLoot: emptyLoot(), pity: null,
        state: clean, reason: 'cap_exceeded',
      };
    }

    const nextState = {
      version: STATE_VERSION,
      seed: clean.seed,
      rngState: rolled.rngState,
      totalKills: clean.totalKills + 1,
      windowKills: completedWindow ? 0 : killsInWindow,
      windowTotals: completedWindow
        ? { iron: 0, leather: 0, gold: 0 }
        : windowTotals,
      lifetimeTotals,
      seenKillIds: { ...clean.seenKillIds, [norm.killId]: norm.monsterId },
      killOrder: [...clean.killOrder, norm.killId],
    };

    return {
      ok: true, duplicate: false, monsterId: norm.monsterId,
      loot, baseLoot,
      pity: pityInfo(clean, nextState, completedWindow, topUp),
      state: nextState, reason: null,
    };
  } catch {
    return {
      ok: false, duplicate: false, monsterId: null, loot: emptyLoot(),
      baseLoot: emptyLoot(), pity: null, state: clean, reason: phase,
    };
  }
}

export function rollMonsterLoot(input, state) {
  return deepFreeze(rollMonsterLootInner(input, state));
}
