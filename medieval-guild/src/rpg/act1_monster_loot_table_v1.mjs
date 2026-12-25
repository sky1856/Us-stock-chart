// act1_monster_loot_table_v1.mjs — Act1 몬스터 루트 테이블 (순수 로직, 렌더/저장/네트워크 없음)
// 계약:
// - fail-closed: 어떤 입력에도 throw 하지 않고 { ok:false } 로 닫힌다.
// - 원본 변형 0: input/state 를 절대 수정하지 않고 새 state 를 반환한다.
// - 결정론: 무작위 API 미사용. 시드 기반 mulberry32 로만 굴린다.
//   같은 seed + 같은 처치 순서 = 같은 결과. 굴림 소비 순서는 고정이다:
//   골드 1회 -> 드롭 항목마다 (확률 1회 + 수량 1회, 미당첨이어도 수량 굴림 소비).
// - 멱등: 같은 killId 재호출은 duplicate:true, 루트 재지급 없음, 카운트/RNG 불변.
// - pity 최소 보장: 20마리 블록마다 철조각(iron_shard) 8 / 가죽(leather) 4 /
//   골드 150 이상을 보장한다. 블록 내 누적(기본 루트 합)이 최소치에 못 미치면
//   20번째 처치 루트에 부족분만 보충(top-up)하고 블록을 리셋한다.
//   이미 최소치를 넘긴 블록은 보충 0 으로 리셋된다(보장 충족).
// - 재료 id 주의: 철조각은 iron_shard 로, forge 의 iron 과 다른 id 다.
//   본편 배선 시 iron_shard -> iron 변환 여부는 배선 쪽에서 명시적으로 정해야 한다.
//   가죽은 forge 와 같은 leather 를 쓴다.

const KILL_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_:\-]{0,79}$/;
const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_SEEN_KILLS = 50000;
const MAX_TOTAL = 1000000000;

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
  minimums: { iron_shard: 8, leather: 4, gold: 150 },
});

// 몬스터 4종 루트 테이블.
// gold: [min, max] 균등 정수. drops: 항목마다 chance 확률로 qty [min,max] 균등 정수.
export const MONSTER_DEFS = deepFreeze([
  {
    id: 'wild_dog', nameKo: '들개', tier: 'normal',
    gold: [3, 8],
    drops: [
      { id: 'leather', chance: 0.45, qty: [1, 1] },
      { id: 'iron_shard', chance: 0.10, qty: [1, 1] },
      { id: 'beast_fang', chance: 0.15, qty: [1, 1] },
    ],
  },
  {
    id: 'ash_slime', nameKo: '잿빛 슬라임', tier: 'normal',
    gold: [2, 6],
    drops: [
      { id: 'iron_shard', chance: 0.35, qty: [1, 1] },
      { id: 'ash_gel', chance: 0.40, qty: [1, 1] },
      { id: 'leather', chance: 0.05, qty: [1, 1] },
    ],
  },
  {
    id: 'field_bandit', nameKo: '들판 도적', tier: 'normal',
    gold: [8, 18],
    drops: [
      { id: 'iron_shard', chance: 0.30, qty: [1, 2] },
      { id: 'leather', chance: 0.25, qty: [1, 1] },
    ],
  },
  {
    id: 'enemy_scout_captain_small', nameKo: '소형 적 정찰대장', tier: 'elite',
    gold: [35, 60],
    drops: [
      { id: 'iron_shard', chance: 1.0, qty: [2, 3] },
      { id: 'leather', chance: 1.0, qty: [1, 2] },
      { id: 'scout_badge', chance: 0.50, qty: [1, 1] },
    ],
  },
]);

const MONSTER_BY_ID = new Map(MONSTER_DEFS.map((d) => [d.id, d]));

export const BLOCK_META = deepFreeze({
  id: 'act1_monster_loot_table_v1',
  version: '1.0.0',
  kind: 'pure-logic',
  deterministic: true,
  failClosed: true,
  mutatesInput: false,
  rng: 'mulberry32',
  monsterIds: MONSTER_DEFS.map((d) => d.id),
  monsterCount: MONSTER_DEFS.length,
  pity: { windowKills: PITY.windowKills, minimums: { ...PITY.minimums } },
  stateVersion: 1,
});

export function listMonsterIds() {
  return MONSTER_DEFS.map((d) => d.id);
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
    return { monsterId: def.id, gold: (def.gold[0] + def.gold[1]) / 2, materials };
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

// seed: 정수 또는 1..128자 문자열. 유효하지 않으면 null.
function normalizeSeed(raw) {
  if (Number.isInteger(raw)) return raw >>> 0;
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

// ---------- 상태 ----------

function freshState(seedUint) {
  return {
    version: 1,
    seed: seedUint,
    rngState: seedUint,
    totalKills: 0,
    windowKills: 0,
    windowTotals: { iron_shard: 0, leather: 0, gold: 0 },
    lifetimeTotals: { iron_shard: 0, leather: 0, gold: 0 },
    seenKillIds: {},
  };
}

// 유효하지 않은 seed 면 null (호출자가 명시적으로 처리해야 한다).
export function createLootState(seed = 1) {
  try {
    const seedUint = normalizeSeed(seed);
    if (seedUint === null) return null;
    return freshState(seedUint);
  } catch { return null; }
}

function isPlainish(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isUint32(v) {
  return Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
}

function isBoundedCount(v) {
  return Number.isInteger(v) && v >= 0 && v <= MAX_TOTAL;
}

function sanitizeTotals(raw) {
  if (!isPlainish(raw)) return null;
  const iron = raw.iron_shard;
  const leather = raw.leather;
  const gold = raw.gold;
  if (!isBoundedCount(iron) || !isBoundedCount(leather) || !isBoundedCount(gold)) return null;
  return { iron_shard: iron, leather, gold };
}

// 외부 state 를 검증해 새 객체로 복사한다. 이상하면 null (fail-closed).
function sanitizeState(raw) {
  if (raw === undefined || raw === null) return freshState(1);
  if (!isPlainish(raw)) return null;
  const seed = raw.seed;
  const rngState = raw.rngState;
  const totalKills = raw.totalKills;
  const windowKills = raw.windowKills;
  if (!isUint32(seed) || !isUint32(rngState)) return null;
  if (!isBoundedCount(totalKills)) return null;
  if (!Number.isInteger(windowKills) || windowKills < 0 || windowKills >= PITY.windowKills) return null;
  const windowTotals = sanitizeTotals(raw.windowTotals);
  const lifetimeTotals = sanitizeTotals(raw.lifetimeTotals);
  if (!windowTotals || !lifetimeTotals) return null;
  const seenRaw = raw.seenKillIds;
  const seenKillIds = {};
  if (seenRaw !== undefined && seenRaw !== null) {
    if (!isPlainish(seenRaw)) return null;
    const keys = Object.keys(seenRaw);
    if (keys.length > MAX_SEEN_KILLS) return null;
    for (const key of keys) {
      if (DANGEROUS.has(key) || !KILL_ID_RE.test(key)) continue;
      const monsterId = seenRaw[key];
      if (typeof monsterId !== 'string' || !MONSTER_BY_ID.has(monsterId)) continue;
      seenKillIds[key] = monsterId;
    }
  }
  return {
    version: 1, seed, rngState, totalKills, windowKills,
    windowTotals, lifetimeTotals, seenKillIds,
  };
}

function normalizeInput(raw) {
  if (!isPlainish(raw)) return null;
  const monsterId = raw.monsterId;
  const killId = raw.killId;
  if (typeof monsterId !== 'string' || !MONSTER_BY_ID.has(monsterId)) return null;
  if (typeof killId !== 'string' || !KILL_ID_RE.test(killId) || DANGEROUS.has(killId)) return null;
  return { monsterId, killId };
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
    topUpApplied: topUp.iron_shard > 0 || topUp.leather > 0 || topUp.gold > 0,
  };
}

// 상태 없는 단발 굴림 (pity 미적용, 미리보기/밸런스 시뮬용).
// input: { monsterId, seed, rollIndex } — 같은 입력이면 항상 같은 결과.
export function rollLoot(input) {
  try {
    if (!isPlainish(input)) return { ok: false, loot: emptyLoot(), reason: 'invalid_input' };
    const monsterId = input.monsterId;
    const seedRaw = input.seed === undefined ? 1 : input.seed;
    const rollIndex = input.rollIndex === undefined ? 0 : input.rollIndex;
    if (typeof monsterId !== 'string' || !MONSTER_BY_ID.has(monsterId)) {
      return { ok: false, loot: emptyLoot(), reason: 'invalid_input' };
    }
    const seedUint = normalizeSeed(seedRaw);
    if (seedUint === null) return { ok: false, loot: emptyLoot(), reason: 'invalid_input' };
    if (!Number.isInteger(rollIndex) || rollIndex < 0 || rollIndex > MAX_TOTAL) {
      return { ok: false, loot: emptyLoot(), reason: 'invalid_input' };
    }
    const derived = hashSeedString(`${seedUint}|${monsterId}|${rollIndex}`);
    const rolled = rollBaseLoot(MONSTER_BY_ID.get(monsterId), derived);
    return {
      ok: true,
      monsterId,
      loot: { gold: rolled.gold, materials: rolled.materials },
      pityApplied: false,
      reason: null,
    };
  } catch {
    return { ok: false, loot: emptyLoot(), reason: 'invalid_input' };
  }
}

// 처치 1회 루트 (pity 적용). input: { monsterId, killId }
// 반환 state 를 호출자가 저장해야 pity 블록/멱등/RNG 연속성이 유지된다.
export function rollMonsterLoot(input, state) {
  try {
    const norm = normalizeInput(input);
    const clean = sanitizeState(state);
    if (!norm || !clean) {
      return {
        ok: false, duplicate: false, monsterId: null, loot: emptyLoot(),
        baseLoot: emptyLoot(), pity: null,
        state: clean ?? freshState(1), reason: 'invalid_input',
      };
    }

    if (Object.prototype.hasOwnProperty.call(clean.seenKillIds, norm.killId)) {
      return {
        ok: true, duplicate: true, monsterId: clean.seenKillIds[norm.killId],
        loot: emptyLoot(), baseLoot: emptyLoot(),
        pity: pityInfo(clean, clean, false, { iron_shard: 0, leather: 0, gold: 0 }),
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
      iron_shard: clean.windowTotals.iron_shard + materialQty(loot.materials, 'iron_shard'),
      leather: clean.windowTotals.leather + materialQty(loot.materials, 'leather'),
      gold: clean.windowTotals.gold + loot.gold,
    };
    const killsInWindow = clean.windowKills + 1;
    const completedWindow = killsInWindow >= PITY.windowKills;
    const topUp = { iron_shard: 0, leather: 0, gold: 0 };

    if (completedWindow) {
      topUp.iron_shard = Math.max(0, PITY.minimums.iron_shard - windowTotals.iron_shard);
      topUp.leather = Math.max(0, PITY.minimums.leather - windowTotals.leather);
      topUp.gold = Math.max(0, PITY.minimums.gold - windowTotals.gold);
      addMaterial(loot.materials, 'iron_shard', topUp.iron_shard);
      addMaterial(loot.materials, 'leather', topUp.leather);
      loot.gold += topUp.gold;
    }

    const nextState = {
      version: 1,
      seed: clean.seed,
      rngState: rolled.rngState,
      totalKills: clean.totalKills + 1,
      windowKills: completedWindow ? 0 : killsInWindow,
      windowTotals: completedWindow
        ? { iron_shard: 0, leather: 0, gold: 0 }
        : windowTotals,
      lifetimeTotals: {
        iron_shard: clean.lifetimeTotals.iron_shard + materialQty(loot.materials, 'iron_shard'),
        leather: clean.lifetimeTotals.leather + materialQty(loot.materials, 'leather'),
        gold: clean.lifetimeTotals.gold + loot.gold,
      },
      seenKillIds: { ...clean.seenKillIds, [norm.killId]: norm.monsterId },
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
      baseLoot: emptyLoot(), pity: null, state: freshState(1), reason: 'invalid_input',
    };
  }
}
