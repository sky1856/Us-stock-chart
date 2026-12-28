// wall_defense_build_v1 — 순수 로직 모듈 (렌더/DOM/시간/난수 없음, 결정적)
// 요새 블록 층별 건설(오두막→목책 주둔지→석조 요새→대성채) + 성벽 방어시설
// (투석기/발리스타/끓는기름/궁수대) 설치·철거·업그레이드.
// 모든 변경은 엄지 2탭: select*(선택·비용표시) → confirmPending(자원확인 확정)
// 또는 cancelPending(취소, 자원 무변경). 실패는 전부 fail-closed:
// { ok:false, reason, state } 이며 state는 입력과 동일 참조(무변경),
// 손상된 state 입력이면 state:null 로 거부한다. 모든 반환값은 동결 스냅샷.

export const MODULE_ID = 'wall_defense_build_v1';
export const VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: VERSION,
  kind: 'pure-logic',
  deterministic: true,
  dependencies: Object.freeze([]),
  twoTap: 'select-then-confirm',
  failClosed: true,
});

export const RESOURCE_KEYS = Object.freeze(['wood', 'stone', 'iron', 'gold']);

// 건물 표: 층별 블록수(layers), 블록당 자원(costPerBlock), 선행조건(prerequisite).
// 총 블록수/총 자원은 표에서 파생해 함께 노출한다.
const BUILDING_DEFS = [
  { id: 'cabin', labelKo: '오두막', layers: [4, 4, 2], prerequisite: null,
    costPerBlock: { wood: 2, stone: 0, iron: 0, gold: 0 } },
  { id: 'palisade', labelKo: '목책 주둔지', layers: [8, 8, 6, 4], prerequisite: 'cabin',
    costPerBlock: { wood: 3, stone: 1, iron: 0, gold: 0 } },
  { id: 'stone_fortress', labelKo: '석조 요새', layers: [12, 12, 10, 8, 6], prerequisite: 'palisade',
    costPerBlock: { wood: 0, stone: 4, iron: 1, gold: 0 } },
  { id: 'grand_castle', labelKo: '대성채', layers: [16, 16, 14, 12, 10, 8], prerequisite: 'stone_fortress',
    costPerBlock: { wood: 0, stone: 5, iron: 2, gold: 1 } },
];

function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}
const sum = (a) => a.reduce((s, n) => s + n, 0);

export const BUILDING_TABLE = deepFreeze(BUILDING_DEFS.map((d) => {
  const totalBlocks = sum(d.layers);
  const totalCost = {};
  for (const k of RESOURCE_KEYS) totalCost[k] = d.costPerBlock[k] * totalBlocks;
  return { ...d, layers: [...d.layers], costPerBlock: { ...d.costPerBlock }, totalBlocks, totalCost };
}));
export const STAGE_ORDER = Object.freeze(BUILDING_TABLE.map((b) => b.id));
const BUILDING_BY_ID = new Map(BUILDING_TABLE.map((b) => [b.id, b]));

// 성벽 방어 슬롯 격자: x 0..7, y 0..2 (인덱스 = y*width + x)
export const WALL_GRID = deepFreeze({ width: 8, height: 3, slotCount: 24 });

// 방어 슬롯 해금(DOT 반례): built=0 초기에는 어떤 방어 슬롯도 설치할 수 없다.
// 행(y)별로 선행 건물 완성 시 해금된다 — y0 오두막 완성, y1 목책 주둔지 완성,
// y2 석조 요새 완성. 설치 선택/확정/복원(상태 검증) 모두 같은 규칙을 적용한다.
export const DEFENSE_SLOT_UNLOCK = deepFreeze([
  { y: 0, requiredStageId: 'cabin' },
  { y: 1, requiredStageId: 'palisade' },
  { y: 2, requiredStageId: 'stone_fortress' },
]);
export function defenseSlotUnlock(y) {
  if (!isInt(y) || y < 0 || y >= WALL_GRID.height) return null;
  const row = DEFENSE_SLOT_UNLOCK[y];
  return deepFreeze({ y: row.y, requiredStageId: row.requiredStageId });
}
function isDefenseSlotUnlocked(built, y) {
  const row = DEFENSE_SLOT_UNLOCK[y];
  if (!row) return false;
  const required = BUILDING_BY_ID.get(row.requiredStageId);
  return built[row.requiredStageId] >= required.totalBlocks;
}

// 방어시설 표: 레벨별 비용(1레벨=설치, 2·3레벨=업그레이드)·사거리·쿨다운(틱)·피해.
// 레벨이 오르면 사거리·피해 증가, 쿨다운 감소(최소 1틱).
export const DEFENSE_TABLE = deepFreeze([
  { id: 'catapult', labelKo: '투석기', minRange: 3, maxLevel: 3, levels: [
    { level: 1, cost: { wood: 8, stone: 6, iron: 2, gold: 0 }, range: 6, cooldown: 5, damage: 40 },
    { level: 2, cost: { wood: 6, stone: 8, iron: 3, gold: 0 }, range: 7, cooldown: 4, damage: 60 },
    { level: 3, cost: { wood: 8, stone: 12, iron: 5, gold: 2 }, range: 8, cooldown: 3, damage: 90 } ] },
  { id: 'ballista', labelKo: '발리스타', minRange: 2, maxLevel: 3, levels: [
    { level: 1, cost: { wood: 10, stone: 0, iron: 4, gold: 0 }, range: 8, cooldown: 4, damage: 30 },
    { level: 2, cost: { wood: 8, stone: 0, iron: 6, gold: 1 }, range: 9, cooldown: 3, damage: 45 },
    { level: 3, cost: { wood: 10, stone: 2, iron: 9, gold: 3 }, range: 10, cooldown: 2, damage: 70 } ] },
  { id: 'boiling_oil', labelKo: '끓는기름', minRange: 0, maxLevel: 3, levels: [
    { level: 1, cost: { wood: 4, stone: 4, iron: 3, gold: 0 }, range: 2, cooldown: 3, damage: 50 },
    { level: 2, cost: { wood: 3, stone: 5, iron: 4, gold: 0 }, range: 2, cooldown: 2, damage: 75 },
    { level: 3, cost: { wood: 4, stone: 7, iron: 6, gold: 1 }, range: 3, cooldown: 2, damage: 110 } ] },
  { id: 'archer_tower', labelKo: '궁수대', minRange: 1, maxLevel: 3, levels: [
    { level: 1, cost: { wood: 8, stone: 2, iron: 1, gold: 0 }, range: 5, cooldown: 2, damage: 15 },
    { level: 2, cost: { wood: 6, stone: 4, iron: 2, gold: 0 }, range: 6, cooldown: 2, damage: 24 },
    { level: 3, cost: { wood: 8, stone: 6, iron: 3, gold: 2 }, range: 7, cooldown: 1, damage: 38 } ] },
]);
const DEFENSE_BY_ID = new Map(DEFENSE_TABLE.map((d) => [d.id, d]));

// 철거 환급 정책: 누적 투자자원의 50% 내림. 쿨다운 중 철거 불가(fail-closed).
export const REFUND_POLICY = deepFreeze({
  numerator: 1, denominator: 2, rounding: 'floor', demolishWhileCooling: false,
});

// ---------- 검증 유틸 (손상 입력 fail-closed) ----------
const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
const isNonNegInt = (v) => isInt(v) && v >= 0;

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return false;
  // 접근자(getter) 프로퍼티는 데이터로 취급하지 않는다.
  for (const k of Object.keys(v)) {
    const desc = Object.getOwnPropertyDescriptor(v, k);
    if (!desc || !('value' in desc)) return false;
  }
  return true;
}
function hasExactKeys(v, keys) {
  if (!isPlainObject(v)) return false;
  const ks = Object.keys(v);
  return ks.length === keys.length && keys.every((k) => Object.hasOwn(v, k));
}
function isResourceBag(v) {
  return hasExactKeys(v, RESOURCE_KEYS) && RESOURCE_KEYS.every((k) => isNonNegInt(v[k]));
}
function zeroResources() { return { wood: 0, stone: 0, iron: 0, gold: 0 }; }
function cloneResources(r) {
  const o = {}; for (const k of RESOURCE_KEYS) o[k] = r[k]; return o;
}
function canAfford(resources, cost) {
  return RESOURCE_KEYS.every((k) => resources[k] >= cost[k]);
}
function missingOf(resources, cost) {
  const o = zeroResources();
  for (const k of RESOURCE_KEYS) o[k] = Math.max(0, cost[k] - resources[k]);
  return o;
}

// ---------- 좌표/인덱스 ----------
export function isValidCoord(x, y) {
  return isInt(x) && isInt(y) && x >= 0 && x < WALL_GRID.width && y >= 0 && y < WALL_GRID.height;
}
export function coordToIndex(x, y) {
  return isValidCoord(x, y) ? y * WALL_GRID.width + x : null;
}
export function indexToCoord(index) {
  if (!isInt(index) || index < 0 || index >= WALL_GRID.slotCount) return null;
  return deepFreeze({ x: index % WALL_GRID.width, y: Math.floor(index / WALL_GRID.width) });
}
// {x,y} 또는 {index} 중 하나만; 둘 다 있으면 서로 일치해야 한다.
function resolveCoord(input) {
  if (!isPlainObject(input)) return null;
  const hasXY = Object.hasOwn(input, 'x') || Object.hasOwn(input, 'y');
  const hasIndex = Object.hasOwn(input, 'index');
  if (hasXY && !(Object.hasOwn(input, 'x') && Object.hasOwn(input, 'y'))) return null;
  if (!hasXY && !hasIndex) return null;
  let fromXY = null; let fromIndex = null;
  if (hasXY) {
    if (!isValidCoord(input.x, input.y)) return null;
    fromXY = { x: input.x, y: input.y };
  }
  if (hasIndex) {
    fromIndex = indexToCoord(input.index);
    if (!fromIndex) return null;
  }
  if (fromXY && fromIndex && (fromXY.x !== fromIndex.x || fromXY.y !== fromIndex.y)) return null;
  return fromXY || { x: fromIndex.x, y: fromIndex.y };
}

// ---------- 파생 계산 ----------
export function getDefenseStats(type, level) {
  const def = DEFENSE_BY_ID.get(type);
  if (!def || !isInt(level) || level < 1 || level > def.maxLevel) return null;
  const lv = def.levels[level - 1];
  return deepFreeze({
    type, labelKo: def.labelKo, level, minRange: def.minRange,
    range: lv.range, cooldown: lv.cooldown, damage: lv.damage, cost: { ...lv.cost },
  });
}
function investedOf(type, level) {
  const def = DEFENSE_BY_ID.get(type);
  const o = zeroResources();
  for (let i = 0; i < level; i++) {
    for (const k of RESOURCE_KEYS) o[k] += def.levels[i].cost[k];
  }
  return o;
}
function refundOf(type, level) {
  const inv = investedOf(type, level);
  const o = zeroResources();
  for (const k of RESOURCE_KEYS) {
    o[k] = Math.floor((inv[k] * REFUND_POLICY.numerator) / REFUND_POLICY.denominator);
  }
  return o;
}
// builtCount번째(0-base) 다음 블록의 층/층내 위치. 완성 시 null.
function nextBlockPos(building, builtCount) {
  let rest = builtCount;
  for (let layer = 0; layer < building.layers.length; layer++) {
    if (rest < building.layers[layer]) return { layerIndex: layer, slotIndex: rest };
    rest -= building.layers[layer];
  }
  return null;
}
function currentStageId(built) {
  for (const b of BUILDING_TABLE) if (built[b.id] < b.totalBlocks) return b.id;
  return null;
}
function defenseAt(state, x, y) {
  return state.defenses.find((d) => d.x === x && d.y === y) || null;
}

// ---------- 상태 검증 ----------
const STATE_KEYS = ['schema', 'version', 'resources', 'built', 'defenses', 'pending'];
const DEFENSE_KEYS = ['x', 'y', 'type', 'level', 'cooldownRemaining', 'invested'];
const PENDING_KEYS = ['kind', 'stageId', 'defenseType', 'x', 'y', 'layerIndex', 'slotIndex', 'cost', 'refund'];

function isValidPending(p, built, defenses) {
  if (p === null) return true;
  if (!hasExactKeys(p, PENDING_KEYS)) return false;
  if (!isResourceBag(p.cost) || !isResourceBag(p.refund)) return false;
  const zero = zeroResources();
  const eq = (a, b) => RESOURCE_KEYS.every((k) => a[k] === b[k]);
  if (p.kind === 'build') {
    const b = BUILDING_BY_ID.get(p.stageId);
    if (!b || p.defenseType !== null || p.x !== null || p.y !== null) return false;
    if (currentStageId(built) !== p.stageId) return false;
    const pos = nextBlockPos(b, built[p.stageId]);
    if (!pos || pos.layerIndex !== p.layerIndex || pos.slotIndex !== p.slotIndex) return false;
    return eq(p.cost, b.costPerBlock) && eq(p.refund, zero);
  }
  if (!isValidCoord(p.x, p.y) || p.stageId !== null || p.layerIndex !== null || p.slotIndex !== null) return false;
  const existing = defenses.find((d) => d.x === p.x && d.y === p.y) || null;
  if (p.kind === 'defense_install') {
    const stats = getDefenseStats(p.defenseType, 1);
    return !!stats && !existing && isDefenseSlotUnlocked(built, p.y)
      && eq(p.cost, stats.cost) && eq(p.refund, zero);
  }
  if (!existing || existing.type !== p.defenseType) return false;
  if (p.kind === 'defense_upgrade') {
    const stats = getDefenseStats(p.defenseType, existing.level + 1);
    return !!stats && eq(p.cost, stats.cost) && eq(p.refund, zero);
  }
  if (p.kind === 'defense_remove') {
    return existing.cooldownRemaining === 0
      && eq(p.cost, zero) && eq(p.refund, refundOf(existing.type, existing.level));
  }
  return false;
}

function isValidState(s) {
  try {
    if (!hasExactKeys(s, STATE_KEYS)) return false;
    if (s.schema !== MODULE_ID || s.version !== VERSION) return false;
    if (!isResourceBag(s.resources)) return false;
    if (!hasExactKeys(s.built, STAGE_ORDER)) return false;
    let prevComplete = true;
    for (const b of BUILDING_TABLE) {
      const n = s.built[b.id];
      if (!isNonNegInt(n) || n > b.totalBlocks) return false;
      if (n > 0 && !prevComplete) return false; // 순서위반 상태는 손상으로 거부
      prevComplete = n === b.totalBlocks;
    }
    if (!Array.isArray(s.defenses) || s.defenses.length > WALL_GRID.slotCount) return false;
    let prevIndex = -1;
    for (const d of s.defenses) {
      if (!hasExactKeys(d, DEFENSE_KEYS)) return false;
      if (!isValidCoord(d.x, d.y)) return false;
      const idx = coordToIndex(d.x, d.y);
      if (idx <= prevIndex) return false; // 중복/비정렬 슬롯 거부
      prevIndex = idx;
      const stats = getDefenseStats(d.type, d.level);
      if (!stats) return false;
      if (!isNonNegInt(d.cooldownRemaining) || d.cooldownRemaining > stats.cooldown) return false;
      if (!isDefenseSlotUnlocked(s.built, d.y)) return false; // 잠긴 슬롯의 시설 = 손상 상태
      if (!isResourceBag(d.invested)) return false;
      const inv = investedOf(d.type, d.level);
      if (!RESOURCE_KEYS.every((k) => d.invested[k] === inv[k])) return false;
    }
    return isValidPending(s.pending, s.built, s.defenses);
  } catch {
    return false;
  }
}

function cloneState(s) {
  return {
    schema: MODULE_ID,
    version: VERSION,
    resources: cloneResources(s.resources),
    built: { ...s.built },
    defenses: s.defenses.map((d) => ({ ...d, invested: cloneResources(d.invested) })),
    pending: s.pending ? {
      ...s.pending,
      cost: cloneResources(s.pending.cost),
      refund: cloneResources(s.pending.refund),
    } : null,
  };
}
function makeState(s) { return deepFreeze(cloneState(s)); }

function fail(state, reason, info) {
  return deepFreeze({ ok: false, reason, state, ...(info ? { info } : {}) });
}
function succeed(state, info) {
  return deepFreeze({ ok: true, reason: null, state, ...(info ? { info } : {}) });
}
// 유효하지 않은 state면 null 반환(호출측이 state:null 로 거부)
function guardState(state) { return isValidState(state) ? state : null; }

// ---------- 생성/자원 ----------
export function createState(input = {}) {
  if (!isPlainObject(input)) return fail(null, 'invalid-input');
  for (const k of Object.keys(input)) if (k !== 'resources') return fail(null, 'invalid-input');
  const resources = zeroResources();
  if (Object.hasOwn(input, 'resources')) {
    if (!isPlainObject(input.resources)) return fail(null, 'invalid-resources');
    for (const k of Object.keys(input.resources)) {
      if (!RESOURCE_KEYS.includes(k) || !isNonNegInt(input.resources[k])) {
        return fail(null, 'invalid-resources');
      }
      resources[k] = input.resources[k];
    }
  }
  const built = {}; for (const id of STAGE_ORDER) built[id] = 0;
  return succeed(makeState({
    schema: MODULE_ID, version: VERSION, resources, built, defenses: [], pending: null,
  }));
}

export function addResources(state, delta) {
  if (!guardState(state)) return fail(null, 'invalid-state');
  if (!isPlainObject(delta)) return fail(state, 'invalid-resources');
  const next = cloneState(state);
  let any = false;
  for (const k of Object.keys(delta)) {
    if (!RESOURCE_KEYS.includes(k) || !isNonNegInt(delta[k])) return fail(state, 'invalid-resources');
    if (delta[k] > 0) any = true;
    next.resources[k] += delta[k];
    if (!Number.isSafeInteger(next.resources[k])) return fail(state, 'resource-overflow');
  }
  if (!any) return fail(state, 'empty-delta');
  return succeed(makeState(next));
}

// ---------- 2탭: 선택 ----------
function selectGuard(state) {
  if (!guardState(state)) return { error: fail(null, 'invalid-state') };
  if (state.pending) return { error: fail(state, 'pending-exists') };
  return {};
}
function withPending(state, pending) {
  const next = cloneState(state);
  next.pending = pending;
  const affordable = canAfford(state.resources, pending.cost);
  return succeed(makeState(next), {
    pending: deepFreeze({ ...pending, cost: { ...pending.cost }, refund: { ...pending.refund } }),
    affordable,
    missing: missingOf(state.resources, pending.cost),
  });
}

// 건물 블록 1개 선택. layerIndex/slotIndex를 지정하면 다음 블록 위치와
// 정확히 일치해야 한다(채워진 슬롯/앞선 위치는 순서위반으로 거부).
export function selectBuild(state, input) {
  const g = selectGuard(state); if (g.error) return g.error;
  if (!isPlainObject(input) || typeof input.stageId !== 'string') return fail(state, 'invalid-input');
  for (const k of Object.keys(input)) {
    if (!['stageId', 'layerIndex', 'slotIndex'].includes(k)) return fail(state, 'invalid-input');
  }
  const building = BUILDING_BY_ID.get(input.stageId);
  if (!building) return fail(state, 'unknown-stage');
  const builtCount = state.built[building.id];
  if (builtCount >= building.totalBlocks) return fail(state, 'stage-complete');
  if (building.prerequisite && state.built[building.prerequisite]
      < BUILDING_BY_ID.get(building.prerequisite).totalBlocks) {
    return fail(state, 'prerequisite-incomplete');
  }
  const pos = nextBlockPos(building, builtCount);
  const hasLayer = Object.hasOwn(input, 'layerIndex');
  const hasSlot = Object.hasOwn(input, 'slotIndex');
  if (hasLayer !== hasSlot) return fail(state, 'invalid-input');
  if (hasLayer) {
    if (!isNonNegInt(input.layerIndex) || !isNonNegInt(input.slotIndex)) {
      return fail(state, 'invalid-input');
    }
    if (input.layerIndex >= building.layers.length
        || input.slotIndex >= building.layers[input.layerIndex]) {
      return fail(state, 'slot-out-of-range');
    }
    // 지정 위치의 선형 순서가 이미 채워졌으면 slot-filled, 앞서면 order-violation
    let linear = input.slotIndex;
    for (let i = 0; i < input.layerIndex; i++) linear += building.layers[i];
    if (linear < builtCount) return fail(state, 'slot-filled');
    if (linear > builtCount) return fail(state, 'order-violation');
  }
  return withPending(state, {
    kind: 'build', stageId: building.id, defenseType: null, x: null, y: null,
    layerIndex: pos.layerIndex, slotIndex: pos.slotIndex,
    cost: cloneResources(building.costPerBlock), refund: zeroResources(),
  });
}

export function selectDefenseInstall(state, input) {
  const g = selectGuard(state); if (g.error) return g.error;
  if (!isPlainObject(input) || typeof input.type !== 'string') return fail(state, 'invalid-input');
  const stats = getDefenseStats(input.type, 1);
  if (!stats) return fail(state, 'unknown-defense-type');
  const coord = resolveCoord(input);
  if (!coord) return fail(state, 'invalid-coord');
  if (!isDefenseSlotUnlocked(state.built, coord.y)) {
    return fail(state, 'defense-slot-locked', {
      x: coord.x, y: coord.y,
      requiredStageId: DEFENSE_SLOT_UNLOCK[coord.y].requiredStageId,
    });
  }
  if (defenseAt(state, coord.x, coord.y)) return fail(state, 'slot-occupied');
  return withPending(state, {
    kind: 'defense_install', stageId: null, defenseType: input.type,
    x: coord.x, y: coord.y, layerIndex: null, slotIndex: null,
    cost: cloneResources(stats.cost), refund: zeroResources(),
  });
}

export function selectDefenseUpgrade(state, input) {
  const g = selectGuard(state); if (g.error) return g.error;
  const coord = resolveCoord(input);
  if (!coord) return fail(state, 'invalid-coord');
  const existing = defenseAt(state, coord.x, coord.y);
  if (!existing) return fail(state, 'slot-empty');
  const stats = getDefenseStats(existing.type, existing.level + 1);
  if (!stats) return fail(state, 'max-level');
  return withPending(state, {
    kind: 'defense_upgrade', stageId: null, defenseType: existing.type,
    x: coord.x, y: coord.y, layerIndex: null, slotIndex: null,
    cost: cloneResources(stats.cost), refund: zeroResources(),
  });
}

export function selectDefenseRemove(state, input) {
  const g = selectGuard(state); if (g.error) return g.error;
  const coord = resolveCoord(input);
  if (!coord) return fail(state, 'invalid-coord');
  const existing = defenseAt(state, coord.x, coord.y);
  if (!existing) return fail(state, 'slot-empty');
  if (existing.cooldownRemaining > 0) {
    return fail(state, 'cooldown-active', { cooldownRemaining: existing.cooldownRemaining });
  }
  return withPending(state, {
    kind: 'defense_remove', stageId: null, defenseType: existing.type,
    x: coord.x, y: coord.y, layerIndex: null, slotIndex: null,
    cost: zeroResources(), refund: refundOf(existing.type, existing.level),
  });
}

// ---------- 2탭: 확정/취소 ----------
// 확정 시점에 순서·슬롯·자원을 재검증한다. 자원부족이면 pending을 유지한 채
// 거부하므로, 자원을 모은 뒤 다시 확정하거나 취소할 수 있다.
export function confirmPending(state) {
  if (!guardState(state)) return fail(null, 'invalid-state');
  const p = state.pending;
  if (!p) return fail(state, 'no-pending');
  if (!canAfford(state.resources, p.cost)) {
    return fail(state, 'insufficient-resources', { missing: missingOf(state.resources, p.cost) });
  }
  // 자원 결과 전부 safe integer인지 먼저 확인(DOT 반례: MAX_SAFE_INTEGER + 철거 환급).
  // 하나라도 overflow면 어떤 자원/시설도 바꾸지 않고 입력 state 그대로 거부한다.
  const nextResources = {};
  for (const k of RESOURCE_KEYS) {
    nextResources[k] = state.resources[k] - p.cost[k] + p.refund[k];
    if (!Number.isSafeInteger(nextResources[k]) || nextResources[k] < 0) {
      return fail(state, 'resource-overflow', { resource: k });
    }
  }
  const next = cloneState(state);
  next.resources = nextResources;
  if (p.kind === 'build') {
    next.built[p.stageId] += 1;
  } else if (p.kind === 'defense_install') {
    next.defenses.push({
      x: p.x, y: p.y, type: p.defenseType, level: 1,
      cooldownRemaining: 0, invested: investedOf(p.defenseType, 1),
    });
    next.defenses.sort((a, b) => coordToIndex(a.x, a.y) - coordToIndex(b.x, b.y));
  } else if (p.kind === 'defense_upgrade') {
    const d = next.defenses.find((e) => e.x === p.x && e.y === p.y);
    d.level += 1;
    d.invested = investedOf(d.type, d.level);
    // 쿨다운 잔여는 새 쿨다운 상한으로 클램프
    d.cooldownRemaining = Math.min(
      d.cooldownRemaining, getDefenseStats(d.type, d.level).cooldown);
  } else if (p.kind === 'defense_remove') {
    next.defenses = next.defenses.filter((e) => !(e.x === p.x && e.y === p.y));
  }
  next.pending = null;
  const applied = deepFreeze({
    ...p, cost: { ...p.cost }, refund: { ...p.refund },
  });
  return succeed(makeState(next), { applied });
}

export function cancelPending(state) {
  if (!guardState(state)) return fail(null, 'invalid-state');
  if (!state.pending) return fail(state, 'no-pending');
  const next = cloneState(state);
  const cancelled = deepFreeze({
    ...state.pending,
    cost: { ...state.pending.cost }, refund: { ...state.pending.refund },
  });
  next.pending = null;
  return succeed(makeState(next), { cancelled });
}

// ---------- 전투 틱/발사 ----------
export function advanceTicks(state, ticks = 1) {
  if (!guardState(state)) return fail(null, 'invalid-state');
  if (!isInt(ticks) || ticks < 1 || ticks > 10000) return fail(state, 'invalid-ticks');
  const next = cloneState(state);
  for (const d of next.defenses) d.cooldownRemaining = Math.max(0, d.cooldownRemaining - ticks);
  return succeed(makeState(next));
}

// 목표 좌표(targetX/targetY, 정수·±64 이내)까지 유클리드 거리로 사거리 판정.
export function fireDefense(state, input) {
  if (!guardState(state)) return fail(null, 'invalid-state');
  if (!isPlainObject(input)) return fail(state, 'invalid-input');
  const coord = resolveCoord(input);
  if (!coord) return fail(state, 'invalid-coord');
  const { targetX, targetY } = input;
  if (!isInt(targetX) || !isInt(targetY)
      || Math.abs(targetX) > 64 || Math.abs(targetY) > 64) {
    return fail(state, 'invalid-target');
  }
  const existing = defenseAt(state, coord.x, coord.y);
  if (!existing) return fail(state, 'slot-empty');
  if (existing.cooldownRemaining > 0) {
    return fail(state, 'cooldown-active', { cooldownRemaining: existing.cooldownRemaining });
  }
  const stats = getDefenseStats(existing.type, existing.level);
  const dx = targetX - coord.x; const dy = targetY - coord.y;
  const distSq = dx * dx + dy * dy;
  if (distSq < stats.minRange * stats.minRange) {
    return fail(state, 'target-too-close', { minRange: stats.minRange, range: stats.range });
  }
  if (distSq > stats.range * stats.range) {
    return fail(state, 'target-out-of-range', { minRange: stats.minRange, range: stats.range });
  }
  const next = cloneState(state);
  const d = next.defenses.find((e) => e.x === coord.x && e.y === coord.y);
  d.cooldownRemaining = stats.cooldown;
  return succeed(makeState(next), {
    type: existing.type, level: existing.level, damage: stats.damage,
    cooldown: stats.cooldown, distanceSquared: distSq,
  });
}

// ---------- 조회 ----------
export function getProgress(state) {
  if (!guardState(state)) return deepFreeze({ ok: false, reason: 'invalid-state' });
  const stages = BUILDING_TABLE.map((b) => {
    const built = state.built[b.id];
    const complete = built === b.totalBlocks;
    const locked = !!b.prerequisite
      && state.built[b.prerequisite] < BUILDING_BY_ID.get(b.prerequisite).totalBlocks;
    const pos = complete ? null : nextBlockPos(b, built);
    return {
      stageId: b.id, labelKo: b.labelKo, built, totalBlocks: b.totalBlocks,
      remainingBlocks: b.totalBlocks - built,
      progressBasisPoints: Math.floor((built * 10000) / b.totalBlocks),
      complete, locked,
      nextLayerIndex: pos ? pos.layerIndex : null,
      nextSlotIndex: pos ? pos.slotIndex : null,
      nextBlockCost: complete ? null : { ...b.costPerBlock },
      prerequisite: b.prerequisite,
    };
  });
  const totalBuilt = sum(stages.map((s) => s.built));
  const totalBlocks = sum(stages.map((s) => s.totalBlocks));
  return deepFreeze({
    ok: true,
    stages,
    currentStageId: currentStageId(state.built),
    totalBuilt, totalBlocks,
    overallBasisPoints: Math.floor((totalBuilt * 10000) / totalBlocks),
    allComplete: totalBuilt === totalBlocks,
    defenseCount: state.defenses.length,
    hasPending: state.pending !== null,
  });
}

// ---------- 저장/복원 (순수 데이터 스냅샷) ----------
export function snapshotState(state) {
  if (!guardState(state)) return deepFreeze({ ok: false, reason: 'invalid-state', snapshot: null });
  const c = cloneState(state);
  return deepFreeze({ ok: true, reason: null, snapshot: { kind: 'snapshot', ...c } });
}

export function restoreState(snapshot) {
  try {
    if (!hasExactKeys(snapshot, ['kind', ...STATE_KEYS])) return fail(null, 'invalid-snapshot');
    if (snapshot.kind !== 'snapshot') return fail(null, 'invalid-snapshot');
    const candidate = {
      schema: snapshot.schema, version: snapshot.version,
      resources: snapshot.resources, built: snapshot.built,
      defenses: snapshot.defenses, pending: snapshot.pending,
    };
    if (!isValidState(candidate)) return fail(null, 'invalid-snapshot');
    return succeed(makeState(candidate));
  } catch {
    return fail(null, 'invalid-snapshot');
  }
}
