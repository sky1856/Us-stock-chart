import { readFileSync } from 'node:fs';
import {
  MODULE_ID, VERSION, BLOCK_META, RESOURCE_KEYS, BUILDING_TABLE, STAGE_ORDER,
  WALL_GRID, DEFENSE_TABLE, REFUND_POLICY, DEFENSE_SLOT_UNLOCK, defenseSlotUnlock,
  isValidCoord, coordToIndex, indexToCoord, getDefenseStats,
  createState, addResources,
  selectBuild, selectDefenseInstall, selectDefenseUpgrade, selectDefenseRemove,
  confirmPending, cancelPending, advanceTicks, fireDefense,
  getProgress, snapshotState, restoreState,
} from '../src/rpg/wall_defense_build_v1.mjs';

let n = 0;
const check = (name, v) => { if (!v) throw Error('FAIL: ' + name); n++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rich = () => createState({ resources: { wood: 10000, stone: 10000, iron: 10000, gold: 10000 } }).state;
const tap2 = (sel) => { // 엄지 2탭: 선택 → 확정
  if (!sel.ok) throw Error('select failed: ' + sel.reason);
  const c = confirmPending(sel.state);
  if (!c.ok) throw Error('confirm failed: ' + c.reason);
  return c.state;
};
const buildBlocks = (state, stageId, count) => {
  let s = state;
  for (let i = 0; i < count; i++) s = tap2(selectBuild(s, { stageId }));
  return s;
};
// 방어 슬롯 전 행 해금 상태: 오두막+목책+석조요새 완성 (DOT 해금 규칙)
const unlockedRich = () => {
  let s = rich();
  for (const id of ['cabin', 'palisade', 'stone_fortress']) {
    s = buildBlocks(s, id, BUILDING_TABLE.find((b) => b.id === id).totalBlocks);
  }
  return s;
};

// --- 메타/표 ---
check('module id/version', MODULE_ID === 'wall_defense_build_v1' && VERSION === '1.0.0');
check('block meta', BLOCK_META.id === MODULE_ID && BLOCK_META.version === VERSION
  && BLOCK_META.deterministic === true && BLOCK_META.failClosed === true
  && BLOCK_META.dependencies.length === 0);
check('stage order', eq(STAGE_ORDER, ['cabin', 'palisade', 'stone_fortress', 'grand_castle']));
check('building labels', eq(BUILDING_TABLE.map((b) => b.labelKo),
  ['오두막', '목책 주둔지', '석조 요새', '대성채']));
check('prerequisite chain', BUILDING_TABLE[0].prerequisite === null
  && BUILDING_TABLE[1].prerequisite === 'cabin'
  && BUILDING_TABLE[2].prerequisite === 'palisade'
  && BUILDING_TABLE[3].prerequisite === 'stone_fortress');
for (const b of BUILDING_TABLE) {
  check('layers sum ' + b.id, b.layers.reduce((s, x) => s + x, 0) === b.totalBlocks);
  for (const k of RESOURCE_KEYS) {
    check('total cost ' + b.id + '/' + k, b.totalCost[k] === b.costPerBlock[k] * b.totalBlocks);
  }
}
check('tables frozen', Object.isFrozen(BUILDING_TABLE) && Object.isFrozen(BUILDING_TABLE[0])
  && Object.isFrozen(BUILDING_TABLE[0].layers) && Object.isFrozen(DEFENSE_TABLE)
  && Object.isFrozen(DEFENSE_TABLE[0].levels[0].cost) && Object.isFrozen(WALL_GRID)
  && Object.isFrozen(REFUND_POLICY) && Object.isFrozen(BLOCK_META));
check('defense types', eq(DEFENSE_TABLE.map((d) => d.id),
  ['catapult', 'ballista', 'boiling_oil', 'archer_tower']));
check('defense labels', eq(DEFENSE_TABLE.map((d) => d.labelKo),
  ['투석기', '발리스타', '끓는기름', '궁수대']));
for (const d of DEFENSE_TABLE) {
  check('levels 1..3 ' + d.id, d.maxLevel === 3 && d.levels.length === 3
    && d.levels.every((l, i) => l.level === i + 1));
  check('range grows ' + d.id, d.levels[2].range >= d.levels[0].range);
  check('cooldown shrinks ' + d.id, d.levels[2].cooldown < d.levels[0].cooldown
    && d.levels.every((l) => l.cooldown >= 1));
  check('damage grows ' + d.id, d.levels[2].damage > d.levels[0].damage);
}
check('refund policy', REFUND_POLICY.numerator === 1 && REFUND_POLICY.denominator === 2
  && REFUND_POLICY.rounding === 'floor' && REFUND_POLICY.demolishWhileCooling === false);

// --- 소스 금지 토큰 (순수성) ---
{
  const src = readFileSync(new URL('../src/rpg/wall_defense_build_v1.mjs', import.meta.url), 'utf8');
  for (const bad of ['Math.' + 'random', 'Da' + 'te', 'docu' + 'ment', 'win' + 'dow',
    'local' + 'Storage', 'set' + 'Timeout', 'set' + 'Interval', 'fet' + 'ch(']) {
    check('forbidden token absent: ' + bad, !src.includes(bad));
  }
}

// --- 좌표/인덱스 ---
check('grid', WALL_GRID.width === 8 && WALL_GRID.height === 3 && WALL_GRID.slotCount === 24);
check('coord valid', isValidCoord(0, 0) && isValidCoord(7, 2));
check('coord invalid', !isValidCoord(8, 0) && !isValidCoord(0, 3) && !isValidCoord(-1, 0)
  && !isValidCoord(1.5, 0) && !isValidCoord('1', 0) && !isValidCoord(NaN, 0));
check('coordToIndex', coordToIndex(0, 0) === 0 && coordToIndex(7, 2) === 23
  && coordToIndex(3, 1) === 11 && coordToIndex(8, 0) === null && coordToIndex(0, -1) === null);
check('indexToCoord', eq(indexToCoord(0), { x: 0, y: 0 }) && eq(indexToCoord(23), { x: 7, y: 2 })
  && indexToCoord(24) === null && indexToCoord(-1) === null && indexToCoord(1.5) === null);
for (let i = 0; i < 24; i++) {
  const c = indexToCoord(i);
  check('index roundtrip ' + i, coordToIndex(c.x, c.y) === i && Object.isFrozen(c));
}

// --- 생성/자원 ---
{
  const r = createState();
  check('create default zero', r.ok && eq(r.state.resources, { wood: 0, stone: 0, iron: 0, gold: 0 })
    && r.state.pending === null && r.state.defenses.length === 0);
  check('create frozen', Object.isFrozen(r.state) && Object.isFrozen(r.state.resources)
    && Object.isFrozen(r.state.built) && Object.isFrozen(r.state.defenses));
  check('create partial resources', createState({ resources: { wood: 5 } }).state.resources.wood === 5);
  for (const bad of [{ resources: { wood: -1 } }, { resources: { wood: 1.5 } },
    { resources: { gem: 1 } }, { resources: null }, { extra: 1 }, null, [], 'x', 3]) {
    const b = createState(bad);
    check('create rejects ' + JSON.stringify(bad), !b.ok && b.state === null);
  }
  const s0 = r.state;
  const a = addResources(s0, { wood: 10, stone: 3 });
  check('addResources', a.ok && a.state.resources.wood === 10 && a.state.resources.stone === 3
    && s0.resources.wood === 0); // 입력 불변
  for (const bad of [{}, { wood: 0 }, { wood: -1 }, { gem: 1 }, null, { wood: '1' }]) {
    const b = addResources(s0, bad);
    check('addResources rejects', !b.ok && b.state === s0);
  }
  check('addResources invalid state', addResources(null, { wood: 1 }).state === null);
  const big = createState({ resources: { wood: Number.MAX_SAFE_INTEGER } }).state;
  check('resource overflow fail-closed', !addResources(big, { wood: 1 }).ok);
}

// --- 2탭 건설 흐름/취소/자원부족 ---
{
  let s = createState({ resources: { wood: 3 } }).state;
  const sel = selectBuild(s, { stageId: 'cabin' });
  check('select build pending', sel.ok && sel.state.pending.kind === 'build'
    && sel.state.pending.layerIndex === 0 && sel.state.pending.slotIndex === 0
    && eq(sel.info.pending.cost, { wood: 2, stone: 0, iron: 0, gold: 0 })
    && sel.info.affordable === true);
  check('select does not deduct', sel.state.resources.wood === 3 && sel.state.built.cabin === 0);
  check('second select blocked by pending', (() => {
    const b = selectBuild(sel.state, { stageId: 'cabin' });
    return !b.ok && b.reason === 'pending-exists' && b.state === sel.state;
  })());
  const cancelled = cancelPending(sel.state);
  check('cancel clears, no deduction', cancelled.ok && cancelled.state.pending === null
    && cancelled.state.resources.wood === 3 && cancelled.state.built.cabin === 0);
  check('cancel without pending', !cancelPending(cancelled.state).ok
    && cancelPending(cancelled.state).reason === 'no-pending');
  check('confirm without pending', confirmPending(cancelled.state).reason === 'no-pending');

  s = tap2(selectBuild(cancelled.state, { stageId: 'cabin' }));
  check('confirm builds 1 block + deducts', s.built.cabin === 1 && s.resources.wood === 1
    && s.pending === null);
  // 자원부족: 선택은 비용 표시, 확정에서 fail-closed + pending 유지
  const poor = selectBuild(s, { stageId: 'cabin' });
  check('select shows unaffordable', poor.ok && poor.info.affordable === false
    && poor.info.missing.wood === 1);
  const denied = confirmPending(poor.state);
  check('insufficient fail-closed', !denied.ok && denied.reason === 'insufficient-resources'
    && denied.state === poor.state && denied.info.missing.wood === 1);
  const topped = addResources(denied.state, { wood: 5 }).state;
  check('confirm after gathering', confirmPending(topped).state.built.cabin === 2);
}

// --- 순서위반/선행조건/채워진 슬롯 ---
{
  const s = rich();
  for (const stageId of ['palisade', 'stone_fortress', 'grand_castle']) {
    const b = selectBuild(s, { stageId });
    check('prerequisite ' + stageId, !b.ok && b.reason === 'prerequisite-incomplete' && b.state === s);
  }
  check('unknown stage', selectBuild(s, { stageId: 'castle' }).reason === 'unknown-stage');
  check('invalid build input', selectBuild(s, null).reason === 'invalid-input'
    && selectBuild(s, { stageId: 'cabin', layerIndex: 0 }).reason === 'invalid-input'
    && selectBuild(s, { stageId: 'cabin', x: 1 }).reason === 'invalid-input');
  check('slot out of range', selectBuild(s, { stageId: 'cabin', layerIndex: 3, slotIndex: 0 })
    .reason === 'slot-out-of-range'
    && selectBuild(s, { stageId: 'cabin', layerIndex: 0, slotIndex: 4 }).reason === 'slot-out-of-range');
  check('order violation ahead', selectBuild(s, { stageId: 'cabin', layerIndex: 0, slotIndex: 1 })
    .reason === 'order-violation'
    && selectBuild(s, { stageId: 'cabin', layerIndex: 1, slotIndex: 0 }).reason === 'order-violation');
  let s2 = buildBlocks(s, 'cabin', 4); // 1층 완성
  const p = getProgress(s2);
  check('layer advance', p.stages[0].nextLayerIndex === 1 && p.stages[0].nextSlotIndex === 0);
  check('filled slot rejected', selectBuild(s2, { stageId: 'cabin', layerIndex: 0, slotIndex: 0 })
    .reason === 'slot-filled'
    && selectBuild(s2, { stageId: 'cabin', layerIndex: 0, slotIndex: 3 }).reason === 'slot-filled');
  check('exact next slot ok', selectBuild(s2, { stageId: 'cabin', layerIndex: 1, slotIndex: 0 }).ok);
  s2 = buildBlocks(s2, 'cabin', 6);
  check('cabin complete', getProgress(s2).stages[0].complete === true
    && getProgress(s2).currentStageId === 'palisade');
  check('complete stage rejected', selectBuild(s2, { stageId: 'cabin' }).reason === 'stage-complete');
  check('next stage unlocked', selectBuild(s2, { stageId: 'palisade' }).ok);
  check('skip fortress still locked', selectBuild(s2, { stageId: 'stone_fortress' })
    .reason === 'prerequisite-incomplete');
}

// --- 전체 건설/진행도 ---
{
  let s = rich();
  const before = { ...s.resources };
  for (const b of BUILDING_TABLE) s = buildBlocks(s, b.id, b.totalBlocks);
  const p = getProgress(s);
  check('all complete', p.allComplete && p.currentStageId === null
    && p.overallBasisPoints === 10000 && p.totalBuilt === p.totalBlocks);
  check('total blocks 160', p.totalBlocks === 10 + 26 + 48 + 76);
  for (const k of RESOURCE_KEYS) {
    const spent = BUILDING_TABLE.reduce((acc, b) => acc + b.totalCost[k], 0);
    check('total spent ' + k, before[k] - s.resources[k] === spent);
  }
  check('progress frozen', Object.isFrozen(p) && Object.isFrozen(p.stages)
    && Object.isFrozen(p.stages[0]));
  const half = buildBlocks(rich(), 'cabin', 5);
  check('basis points', getProgress(half).stages[0].progressBasisPoints === 5000
    && getProgress(half).stages[1].locked === true
    && getProgress(half).stages[1].progressBasisPoints === 0);
  check('progress invalid state', getProgress(null).ok === false
    && getProgress({}).reason === 'invalid-state');
}

// --- 방어시설 설치/점유/좌표 ---
{
  let s = unlockedRich();
  const sel = selectDefenseInstall(s, { type: 'catapult', x: 3, y: 1 });
  check('install select', sel.ok && sel.state.pending.kind === 'defense_install'
    && eq(sel.info.pending.cost, getDefenseStats('catapult', 1).cost));
  const beforeRes = { ...sel.state.resources };
  s = tap2(sel);
  check('install confirm', s.defenses.length === 1 && s.defenses[0].type === 'catapult'
    && s.defenses[0].level === 1 && s.defenses[0].cooldownRemaining === 0
    && beforeRes.wood - s.resources.wood === 8);
  check('occupied slot', selectDefenseInstall(s, { type: 'ballista', x: 3, y: 1 })
    .reason === 'slot-occupied');
  check('install by index', tap2(selectDefenseInstall(s, { type: 'ballista', index: 0 }))
    .defenses.length === 2);
  check('index/xy mismatch', selectDefenseInstall(s, { type: 'ballista', x: 0, y: 0, index: 1 })
    .reason === 'invalid-coord');
  check('index/xy match ok', selectDefenseInstall(s, { type: 'ballista', x: 0, y: 0, index: 0 }).ok);
  for (const bad of [{ type: 'ballista', x: 8, y: 0 }, { type: 'ballista', x: 0, y: 3 },
    { type: 'ballista', x: -1, y: 0 }, { type: 'ballista', index: 24 },
    { type: 'ballista', index: -1 }, { type: 'ballista' }, { type: 'ballista', x: 1 },
    { type: 'ballista', x: 1.5, y: 0 }]) {
    check('install bad coord ' + JSON.stringify(bad),
      selectDefenseInstall(s, bad).reason === 'invalid-coord');
  }
  check('unknown defense type', selectDefenseInstall(s, { type: 'cannon', x: 0, y: 0 })
    .reason === 'unknown-defense-type');
  // 자원부족 설치 확정 거부 (오두막 완성으로 y0 해금 후 wood 1만 남김)
  const poor = buildBlocks(createState({ resources: { wood: 21 } }).state, 'cabin', 10);
  const denied = confirmPending(selectDefenseInstall(poor, { type: 'archer_tower', x: 0, y: 0 }).state);
  check('install insufficient', !denied.ok && denied.reason === 'insufficient-resources'
    && denied.state.defenses.length === 0 && denied.state.pending !== null);
  // 취소 시 무변경
  const c = cancelPending(selectDefenseInstall(s, { type: 'boiling_oil', x: 1, y: 1 }).state);
  check('install cancel', c.ok && eq(c.state.resources, s.resources)
    && c.state.defenses.length === s.defenses.length);
}

// --- 업그레이드/최대레벨/스탯 성장 ---
{
  let s = tap2(selectDefenseInstall(unlockedRich(), { type: 'archer_tower', x: 2, y: 2 }));
  check('upgrade empty slot', selectDefenseUpgrade(s, { x: 0, y: 0 }).reason === 'slot-empty');
  check('upgrade bad coord', selectDefenseUpgrade(s, { x: 9, y: 0 }).reason === 'invalid-coord');
  const up1 = selectDefenseUpgrade(s, { x: 2, y: 2 });
  check('upgrade cost = level2 cost', eq(up1.info.pending.cost, getDefenseStats('archer_tower', 2).cost));
  s = tap2(up1);
  check('level 2', s.defenses[0].level === 2);
  s = tap2(selectDefenseUpgrade(s, { index: coordToIndex(2, 2) }));
  check('level 3 max', s.defenses[0].level === 3
    && selectDefenseUpgrade(s, { x: 2, y: 2 }).reason === 'max-level');
  check('stats invalid', getDefenseStats('archer_tower', 0) === null
    && getDefenseStats('archer_tower', 4) === null && getDefenseStats('nope', 1) === null
    && getDefenseStats('archer_tower', 1.5) === null);
  const st1 = getDefenseStats('catapult', 1); const st3 = getDefenseStats('catapult', 3);
  check('catapult growth', st3.range > st1.range && st3.cooldown < st1.cooldown
    && st3.damage > st1.damage && Object.isFrozen(st1) && Object.isFrozen(st1.cost));
}

// --- 발사/사거리/쿨다운 ---
{
  let s = tap2(selectDefenseInstall(unlockedRich(), { type: 'catapult', x: 0, y: 0 }));
  check('fire empty', fireDefense(s, { x: 1, y: 1, targetX: 5, targetY: 0 }).reason === 'slot-empty');
  check('fire bad coord', fireDefense(s, { x: 8, y: 0, targetX: 5, targetY: 0 }).reason === 'invalid-coord');
  check('fire bad target', fireDefense(s, { x: 0, y: 0, targetX: 1.5, targetY: 0 }).reason === 'invalid-target'
    && fireDefense(s, { x: 0, y: 0, targetX: 100, targetY: 0 }).reason === 'invalid-target');
  check('too close (minRange)', fireDefense(s, { x: 0, y: 0, targetX: 2, targetY: 0 })
    .reason === 'target-too-close');
  check('out of range', fireDefense(s, { x: 0, y: 0, targetX: 7, targetY: 0 })
    .reason === 'target-out-of-range');
  const fired = fireDefense(s, { x: 0, y: 0, targetX: 6, targetY: 0 }); // 사거리 경계
  check('fire at max range', fired.ok && fired.info.damage === 40
    && fired.state.defenses[0].cooldownRemaining === 5);
  const again = fireDefense(fired.state, { x: 0, y: 0, targetX: 6, targetY: 0 });
  check('cooldown blocks fire', !again.ok && again.reason === 'cooldown-active'
    && again.info.cooldownRemaining === 5 && again.state === fired.state);
  check('ticks invalid', advanceTicks(fired.state, 0).reason === 'invalid-ticks'
    && advanceTicks(fired.state, -1).reason === 'invalid-ticks'
    && advanceTicks(fired.state, 1.5).reason === 'invalid-ticks');
  let t = advanceTicks(fired.state, 4).state;
  check('cooldown remaining 1', t.defenses[0].cooldownRemaining === 1
    && !fireDefense(t, { x: 0, y: 0, targetX: 6, targetY: 0 }).ok);
  t = advanceTicks(t).state;
  check('cooldown ready', t.defenses[0].cooldownRemaining === 0
    && fireDefense(t, { x: 0, y: 0, targetX: 3, targetY: 0 }).ok); // 최소사거리 경계
  check('ticks clamp at 0', advanceTicks(t, 100).state.defenses[0].cooldownRemaining === 0);
  // 끓는기름: 근거리 전용
  let oil = tap2(selectDefenseInstall(unlockedRich(), { type: 'boiling_oil', x: 4, y: 1 }));
  check('oil point blank ok', fireDefense(oil, { x: 4, y: 1, targetX: 4, targetY: 1 }).ok);
  check('oil far rejected', fireDefense(oil, { x: 4, y: 1, targetX: 7, targetY: 1 })
    .reason === 'target-out-of-range');
  // 업그레이드 시 쿨다운 잔여 클램프 (투석기 cd5 → L3 cd3)
  let c = tap2(selectDefenseInstall(unlockedRich(), { type: 'catapult', x: 0, y: 0 }));
  c = fireDefense(c, { x: 0, y: 0, targetX: 6, targetY: 0 }).state; // 잔여 5
  c = tap2(selectDefenseUpgrade(c, { x: 0, y: 0 })); // L2 cd4
  check('upgrade clamps cooldown', c.defenses[0].cooldownRemaining === 4);
}

// --- 철거/환급 정책 ---
{
  let s = tap2(selectDefenseInstall(unlockedRich(), { type: 'ballista', x: 1, y: 0 }));
  s = tap2(selectDefenseUpgrade(s, { x: 1, y: 0 })); // 누적 wood18 iron10 gold1
  check('remove empty', selectDefenseRemove(s, { x: 0, y: 0 }).reason === 'slot-empty');
  const sel = selectDefenseRemove(s, { x: 1, y: 0 });
  check('refund 50% floor', sel.ok && eq(sel.info.pending.refund,
    { wood: 9, stone: 0, iron: 5, gold: 0 })); // gold 1 → 0 (내림)
  const beforeRes = { ...s.resources };
  const after = tap2(sel);
  check('remove confirm refund applied', after.defenses.length === 0
    && after.resources.wood === beforeRes.wood + 9
    && after.resources.iron === beforeRes.iron + 5
    && after.resources.gold === beforeRes.gold);
  check('slot reusable after remove',
    tap2(selectDefenseInstall(after, { type: 'catapult', x: 1, y: 0 })).defenses.length === 1);
  // 쿨다운 중 철거 불가
  let c = tap2(selectDefenseInstall(unlockedRich(), { type: 'archer_tower', x: 0, y: 0 }));
  c = fireDefense(c, { x: 0, y: 0, targetX: 5, targetY: 0 }).state;
  const blocked = selectDefenseRemove(c, { x: 0, y: 0 });
  check('demolish while cooling blocked', !blocked.ok && blocked.reason === 'cooldown-active'
    && blocked.info.cooldownRemaining === 2 && blocked.state === c);
  c = advanceTicks(c, 2).state;
  check('demolish after cooldown ok', selectDefenseRemove(c, { x: 0, y: 0 }).ok);
  // 철거 취소 시 환급 없음
  const cancelled = cancelPending(selectDefenseRemove(c, { x: 0, y: 0 }).state);
  check('remove cancel no refund', cancelled.ok && eq(cancelled.state.resources, c.resources)
    && cancelled.state.defenses.length === 1);
}

// --- 부분상태 저장/복원 ---
{
  let s = buildBlocks(rich(), 'cabin', 10);
  s = buildBlocks(s, 'palisade', 7); // 부분 건설
  s = tap2(selectDefenseInstall(s, { type: 'catapult', x: 3, y: 0 }));
  s = tap2(selectDefenseUpgrade(s, { x: 3, y: 0 }));
  s = fireDefense(s, { x: 3, y: 0, targetX: 9, targetY: 0 }).state; // 쿨다운 잔여 포함
  s = selectBuild(s, { stageId: 'palisade' }).state; // pending 포함 부분상태
  const snap = snapshotState(s);
  check('snapshot ok frozen', snap.ok && Object.isFrozen(snap.snapshot)
    && Object.isFrozen(snap.snapshot.defenses) && Object.isFrozen(snap.snapshot.pending));
  const roundTrip = restoreState(JSON.parse(JSON.stringify(snap.snapshot)));
  check('restore roundtrip equal', roundTrip.ok && eq(roundTrip.state, s));
  check('restored pending confirmable', confirmPending(roundTrip.state).state.built.palisade === 8);
  check('snapshot invalid state', snapshotState(null).ok === false
    && snapshotState({}).snapshot === null);
  // 손상 스냅샷 반례
  const clone = () => JSON.parse(JSON.stringify(snap.snapshot));
  const corrupt = (mutate) => { const c = clone(); mutate(c); return restoreState(c); };
  const cases = [
    ['wrong kind', (c) => { c.kind = 'state'; }],
    ['wrong schema', (c) => { c.schema = 'other'; }],
    ['wrong version', (c) => { c.version = '9.9.9'; }],
    ['extra key', (c) => { c.hack = 1; }],
    ['missing key', (c) => { delete c.resources; }],
    ['negative resource', (c) => { c.resources.wood = -1; }],
    ['float resource', (c) => { c.resources.wood = 1.5; }],
    ['built over total', (c) => { c.built.cabin = 11; }],
    ['order violation built', (c) => { c.built.cabin = 9; }], // 목책 7인데 오두막 미완성
    ['unknown stage key', (c) => { c.built.extra = 0; }],
    ['defense bad coord', (c) => { c.defenses[0].x = 8; }],
    ['defense bad type', (c) => { c.defenses[0].type = 'cannon'; }],
    ['defense bad level', (c) => { c.defenses[0].level = 4; }],
    ['cooldown over max', (c) => { c.defenses[0].cooldownRemaining = 99; }],
    ['invested tampered', (c) => { c.defenses[0].invested.wood += 1; }],
    ['duplicate slot', (c) => { c.defenses.push({ ...c.defenses[0] }); }],
    ['pending cost tampered', (c) => { c.pending.cost.wood = 0; }],
    ['pending wrong slot', (c) => { c.pending.slotIndex += 1; }],
    ['pending unknown kind', (c) => { c.pending.kind = 'cheat'; }],
  ];
  for (const [name, mutate] of cases) {
    const r = corrupt(mutate);
    check('corrupt snapshot: ' + name, !r.ok && r.state === null);
  }
  for (const bad of [null, [], 'x', 42, {}]) {
    check('restore rejects non-snapshot', !restoreState(bad).ok);
  }
  const evil = clone();
  Object.defineProperty(evil, 'resources', { get() { throw Error('getter'); } });
  check('getter snapshot rejected', !restoreState(evil).ok);
  // 정렬되지 않은 방어 배열 거부
  let two = tap2(selectDefenseInstall(unlockedRich(), { type: 'catapult', x: 5, y: 2 }));
  two = tap2(selectDefenseInstall(two, { type: 'ballista', x: 0, y: 0 }));
  check('defenses kept sorted', two.defenses[0].x === 0 && two.defenses[1].x === 5);
  const unsorted = JSON.parse(JSON.stringify(snapshotState(two).snapshot));
  unsorted.defenses.reverse();
  check('unsorted defenses rejected', !restoreState(unsorted).ok);
}

// --- 손상 state 입력 fail-closed (전 API) ---
{
  const good = rich();
  const tampered = JSON.parse(JSON.stringify(snapshotState(good).snapshot));
  delete tampered.kind;
  tampered.built.grand_castle = 1; // 순서위반 상태
  for (const [name, fn] of [
    ['selectBuild', () => selectBuild(tampered, { stageId: 'cabin' })],
    ['selectInstall', () => selectDefenseInstall(tampered, { type: 'catapult', x: 0, y: 0 })],
    ['confirm', () => confirmPending(tampered)],
    ['cancel', () => cancelPending(tampered)],
    ['fire', () => fireDefense(tampered, { x: 0, y: 0, targetX: 5, targetY: 0 })],
    ['ticks', () => advanceTicks(tampered)],
    ['addResources', () => addResources(tampered, { wood: 1 })],
  ]) {
    const r = fn();
    check('tampered state rejected: ' + name, !r.ok && r.reason === 'invalid-state' && r.state === null);
  }
  check('null state rejected', selectBuild(null, { stageId: 'cabin' }).state === null
    && confirmPending(undefined).ok === false);
  // 입력 state 불변성: 동결된 state로 전 흐름 수행해도 원본 유지
  const frozenBefore = JSON.stringify(good);
  tap2(selectBuild(good, { stageId: 'cabin' }));
  check('input state unmutated', JSON.stringify(good) === frozenBefore);
}

// --- DOT 반례 마감 ---
{
  // (1) built=0 초기: 전 행 방어 슬롯 설치 거부, state 무변경
  const s0 = rich();
  for (const y of [0, 1, 2]) {
    const r = selectDefenseInstall(s0, { type: 'catapult', x: 0, y });
    check('DOT1 built0 슬롯 잠김 y=' + y, !r.ok && r.reason === 'defense-slot-locked'
      && r.state === s0 && r.info.requiredStageId === DEFENSE_SLOT_UNLOCK[y].requiredStageId);
  }
  check('DOT1 해금표', eq(DEFENSE_SLOT_UNLOCK.map((r) => r.requiredStageId),
    ['cabin', 'palisade', 'stone_fortress'])
    && defenseSlotUnlock(1).requiredStageId === 'palisade'
    && defenseSlotUnlock(3) === null && Object.isFrozen(DEFENSE_SLOT_UNLOCK));
  // 부분 완성으로는 해금 안 됨, 완성 시 해당 행만 해금
  let s = buildBlocks(rich(), 'cabin', 9);
  check('DOT1 오두막 9/10 잠김', selectDefenseInstall(s, { type: 'catapult', x: 0, y: 0 }).reason
    === 'defense-slot-locked');
  s = buildBlocks(s, 'cabin', 1);
  check('DOT1 오두막 완성 y0 해금/y1 잠김',
    selectDefenseInstall(s, { type: 'catapult', x: 0, y: 0 }).ok
    && selectDefenseInstall(s, { type: 'catapult', x: 0, y: 1 }).reason === 'defense-slot-locked');
  s = buildBlocks(s, 'palisade', 26);
  check('DOT1 목책 완성 y1 해금/y2 잠김',
    selectDefenseInstall(s, { type: 'catapult', x: 0, y: 1 }).ok
    && selectDefenseInstall(s, { type: 'catapult', x: 0, y: 2 }).reason === 'defense-slot-locked');
  s = buildBlocks(s, 'stone_fortress', 48);
  check('DOT1 석조요새 완성 y2 해금', selectDefenseInstall(s, { type: 'catapult', x: 0, y: 2 }).ok);
  // 복원 경로: 잠긴 행에 시설이 있는 스냅샷 거부
  const withDefense = tap2(selectDefenseInstall(unlockedRich(), { type: 'catapult', x: 0, y: 2 }));
  const snapLocked = JSON.parse(JSON.stringify(snapshotState(withDefense).snapshot));
  snapLocked.built.stone_fortress = 47; // y2 잠김 상태로 되돌림 (순서 자체는 유효)
  const restoredLocked = restoreState(snapLocked);
  check('DOT1 잠긴 슬롯 시설 복원 거부', !restoredLocked.ok && restoredLocked.state === null);
  // 복원 경로: 잠긴 행 설치 pending 스냅샷 거부 + 직접 확정도 거부
  const pendingInstall = selectDefenseInstall(unlockedRich(), { type: 'catapult', x: 1, y: 2 }).state;
  const snapPending = JSON.parse(JSON.stringify(snapshotState(pendingInstall).snapshot));
  snapPending.built.stone_fortress = 47;
  check('DOT1 잠긴 슬롯 pending 복원 거부', !restoreState(snapPending).ok);
  const tamperedPending = { ...snapPending };
  delete tamperedPending.kind;
  const confirmTampered = confirmPending(tamperedPending);
  check('DOT1 잠긴 슬롯 pending 확정 거부', !confirmTampered.ok
    && confirmTampered.reason === 'invalid-state' && confirmTampered.state === null);
  // (2) 자원 MAX_SAFE_INTEGER + 철거 환급 overflow: 실패 무변경
  const maxSnap = JSON.parse(JSON.stringify(snapshotState(withDefense).snapshot));
  maxSnap.resources = { wood: Number.MAX_SAFE_INTEGER, stone: 10, iron: 10, gold: 10 };
  const maxState = restoreState(maxSnap).state;
  const selRemove = selectDefenseRemove(maxState, { x: 0, y: 2 });
  check('DOT2 철거 선택 환급 존재', selRemove.ok && selRemove.info.pending.refund.wood > 0);
  const overflowed = confirmPending(selRemove.state);
  check('DOT2 환급 overflow 거부 무변경', !overflowed.ok
    && overflowed.reason === 'resource-overflow'
    && overflowed.state === selRemove.state
    && overflowed.state.resources.wood === Number.MAX_SAFE_INTEGER
    && overflowed.state.defenses.length === 1
    && overflowed.state.pending !== null);
  // 일부 자원만 overflow여도 다른 자원 환급까지 전부 무변경
  const mixedSnap = JSON.parse(JSON.stringify(snapshotState(withDefense).snapshot));
  mixedSnap.resources = { wood: 0, stone: Number.MAX_SAFE_INTEGER, iron: 0, gold: 0 };
  const mixedSel = selectDefenseRemove(restoreState(mixedSnap).state, { x: 0, y: 2 });
  const mixedResult = confirmPending(mixedSel.state);
  check('DOT2 부분 overflow 전체 무변경', !mixedResult.ok
    && mixedResult.reason === 'resource-overflow'
    && mixedResult.state === mixedSel.state
    && mixedResult.state.resources.wood === 0
    && mixedResult.state.defenses.length === 1);
  // overflow 없는 경계: MAX-환급액이면 정확히 MAX까지 허용
  const refund = selRemove.info.pending.refund;
  const edgeSnap = JSON.parse(JSON.stringify(snapshotState(withDefense).snapshot));
  edgeSnap.resources = {
    wood: Number.MAX_SAFE_INTEGER - refund.wood, stone: 0, iron: 0, gold: 0,
  };
  const edgeSel = selectDefenseRemove(restoreState(edgeSnap).state, { x: 0, y: 2 });
  const edgeResult = confirmPending(edgeSel.state);
  check('DOT2 경계 MAX 도달 허용', edgeResult.ok
    && edgeResult.state.resources.wood === Number.MAX_SAFE_INTEGER
    && Number.isSafeInteger(edgeResult.state.resources.stone));
}

console.log('wall_defense_build_v1 QA: ' + n + ' PASS');
