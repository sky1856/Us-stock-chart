// abyss_talents.js 단위 테스트 (MUSE, 블록 20) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_abyss_talents_test.js
import {
  GRID_WIDTH, GRID_HEIGHT, MAGIC_FIND_CAP, CHARM_SIZES, CHARMS,
  normalizeSize, sizeInfo, getCharm, listCharms, validateCharmData,
  resolveCharm, createGrid, cellsFor, sanitizeGrid, validateGrid,
  listPlacements, findPlacement, placementAt, occupancyGrid,
  usedCellCount, freeCellCount, canPlace, placeCharm, findFirstFit,
  autoPlace, removeCharm, removeCharmAt, moveCharm, clearGrid,
  sumPassiveStats, gridSummary, existingBonusOf, cappedDropRate,
  cappedMagicFind, effectivePassiveStats, rollCharm, rngValue,
  makeCharmDropId, assignDropId, isPreviewCharm, hasDropId,
  issuedIdOf, isIssuedCharmRecord,
  transferCharmToGrid, returnCharmToBag, movePersistedCharm,
  validatePersistableState, recoverPersistableState,
} from '../src/rpg/abyss_talents.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── 격자·크기·카탈로그 ────────────────────────────────────────────
check('grid 6x4', GRID_WIDTH === 6 && GRID_HEIGHT === 4);
check('sizes 1x1 1x2 1x3',
  CHARM_SIZES.small.height === 1 && CHARM_SIZES.medium.height === 2
  && CHARM_SIZES.large.height === 3
  && Object.values(CHARM_SIZES).every((s) => s.width === 1));
check('normalizeSize aliases',
  normalizeSize('소형') === 'small' && normalizeSize('중') === 'medium'
  && normalizeSize('grand') === 'large' && normalizeSize(2) === 'medium');
check('normalizeSize unknown null',
  normalizeSize('huge') === null && normalizeSize(4) === null
  && normalizeSize(null) === null && sizeInfo('huge') === null);
check('catalog valid', validateCharmData().length === 0);
check('catalog has each size',
  listCharms('small').length >= 3 && listCharms('medium').length >= 3
  && listCharms('large').length >= 3 && listCharms().length === CHARMS.length);
check('listCharms unknown size empty', listCharms('huge').length === 0);
check('getCharm unknown null', getCharm('nope') === null && getCharm(42) === null);
check('cellsFor large vertical',
  eq(cellsFor('large', 2, 1), [{ x: 2, y: 1 }, { x: 2, y: 2 }, { x: 2, y: 3 }]));
check('cellsFor invalid empty',
  cellsFor('huge', 0, 0).length === 0 && cellsFor('small', 0.5, 0).length === 0);

// ── 기본 배치 ─────────────────────────────────────────────────────
let g = createGrid();
check('empty grid', g.placements.length === 0 && freeCellCount(g) === 24
  && usedCellCount(g) === 0);
check('empty stats zero', eq(sumPassiveStats(g),
  { life: 0, mana: 0, moveSpeed: 0, allResist: 0, goldFind: 0, magicFind: 0 }));

const p1 = placeCharm(g, 'ember_shard', 0, 0);
check('place small ok', p1.ok && p1.placement.uid === 'ember_shard'
  && p1.placement.height === 1);
check('input grid not mutated', g.placements.length === 0);
g = p1.grid;
const p2 = placeCharm(g, { uid: 'guard-1', templateId: 'guardian_tablet' }, 1, 0);
check('place medium ok', p2.ok && p2.placement.height === 2);
g = p2.grid;
const p3 = placeCharm(g, { uid: 'heart-1', templateId: 'abyss_heart' }, 2, 1);
check('place large at y=1 fits (1+3=4)', p3.ok);
g = p3.grid;
check('used cells 1+2+3', usedCellCount(g) === 6 && freeCellCount(g) === 18);
check('passive sum',
  eq(sumPassiveStats(g),
    { life: 12 + 20 + 45, mana: 0, moveSpeed: 0, allResist: 5 + 10, goldFind: 0, magicFind: 0 }));
check('occupancy rows',
  occupancyGrid(g)[0][0] === 'ember_shard'
  && occupancyGrid(g)[1][1] === 'guard-1'
  && occupancyGrid(g)[3][2] === 'heart-1'
  && occupancyGrid(g)[0][2] === null);
check('placementAt middle cell', placementAt(g, 2, 2)?.uid === 'heart-1');
check('placementAt empty null', placementAt(g, 5, 3) === null);
check('findPlacement', findPlacement(g, 'guard-1')?.templateId === 'guardian_tablet');
check('validateGrid clean', validateGrid(g).ok);
check('gridSummary', gridSummary(g).charmCount === 3
  && gridSummary(g).usedCells === 6);

// ── 경계 차단 (반례) ──────────────────────────────────────────────
const before = JSON.stringify(g);
for (const [name, x, y] of [
  ['x negative', -1, 0], ['y negative', 0, -1],
  ['x beyond 6', 6, 0], ['y beyond 4', 0, 4],
  ['x far', 100, 0], ['y far', 0, 100],
]) {
  const r = placeCharm(g, { uid: `edge-${name}`, templateId: 'tide_shard' }, x, y);
  check(`out_of_bounds ${name}`, !r.ok && r.reason === 'out_of_bounds'
    && JSON.stringify(r.grid) === before);
}
check('large overflow bottom blocked',
  placeCharm(g, { uid: 'big-1', templateId: 'gilded_monolith' }, 5, 2).reason
    === 'out_of_bounds');
check('medium overflow bottom blocked',
  placeCharm(g, { uid: 'med-1', templateId: 'sage_tablet' }, 5, 3).reason
    === 'out_of_bounds');
check('large exactly fits bottom',
  placeCharm(createGrid(), { uid: 'big-2', templateId: 'gilded_monolith' }, 5, 1).ok);
check('non-integer position blocked',
  placeCharm(g, { uid: 'frac', templateId: 'tide_shard' }, 0.5, 0).reason
    === 'invalid_position');
check('NaN position blocked',
  placeCharm(g, { uid: 'nan', templateId: 'tide_shard' }, NaN, 0).reason
    === 'invalid_position');
check('string position blocked',
  placeCharm(g, { uid: 'str', templateId: 'tide_shard' }, '0', 0).reason
    === 'invalid_position');
check('position object form',
  placeCharm(createGrid(), 'tide_shard', { x: 3, y: 2 }).ok);

// ── 겹침 차단 (반례) ──────────────────────────────────────────────
check('overlap same cell blocked',
  placeCharm(g, { uid: 'ov-1', templateId: 'tide_shard' }, 0, 0).reason === 'overlap');
check('overlap medium body blocked',
  placeCharm(g, { uid: 'ov-2', templateId: 'tide_shard' }, 1, 1).reason === 'overlap');
check('overlap large tail blocked',
  placeCharm(g, { uid: 'ov-3', templateId: 'sage_tablet' }, 2, 2).reason === 'overlap');
check('overlap leaves grid unchanged',
  JSON.stringify(placeCharm(g, { uid: 'ov-4', templateId: 'tide_shard' }, 0, 0).grid)
    === before);
check('adjacent cell ok',
  placeCharm(g, { uid: 'adj-1', templateId: 'tide_shard' }, 0, 1).ok);
check('canPlace mirrors place',
  canPlace(g, { uid: 'cp-1', templateId: 'tide_shard' }, 0, 0).reason === 'overlap'
  && canPlace(g, { uid: 'cp-1', templateId: 'tide_shard' }, 0, 1).ok
  && canPlace(g, { uid: 'cp-1', templateId: 'tide_shard' }, 0, 1).cells.length === 1);

// ── 같은 고유 ID 중복 배치 차단 (닷 ACK) ──────────────────────────
check('duplicate uid blocked even on empty cell',
  placeCharm(g, { uid: 'guard-1', templateId: 'sage_tablet' }, 5, 0).reason
    === 'duplicate_id');
check('duplicate catalog id blocked',
  placeCharm(g, 'ember_shard', 5, 0).reason === 'duplicate_id');
check('duplicate leaves stats unchanged',
  eq(sumPassiveStats(placeCharm(g, 'ember_shard', 5, 0).grid), sumPassiveStats(g)));
check('same template different uid allowed (non-unique)',
  placeCharm(g, { uid: 'ember-2', templateId: 'ember_shard' }, 5, 0).ok);
check('unique template second uid blocked',
  placeCharm(g, { uid: 'heart-2', templateId: 'abyss_heart' }, 5, 0).reason
    === 'duplicate_unique');
check('autoPlace duplicate blocked',
  autoPlace(g, { uid: 'guard-1', templateId: 'sage_tablet' }).reason === 'duplicate_id');
check('autoPlace unique duplicate blocked',
  autoPlace(g, { uid: 'heart-3', templateId: 'abyss_heart' }).reason
    === 'duplicate_unique');

// ── 미지 부적·크기·스탯 (반례) ────────────────────────────────────
check('unknown charm string blocked',
  placeCharm(g, 'nope', 5, 0).reason === 'unknown_charm');
check('unknown template blocked',
  placeCharm(g, { uid: 'u1', templateId: 'nope' }, 5, 0).reason === 'unknown_charm');
check('null charm blocked', placeCharm(g, null, 5, 0).ok === false);
check('missing uid blocked',
  placeCharm(g, { size: 'small', stats: { life: 5 } }, 5, 0).reason === 'invalid_id');
check('empty uid blocked',
  placeCharm(g, { uid: '  ', templateId: 'tide_shard' }, 5, 0).reason === 'invalid_id');
check('unknown size blocked',
  placeCharm(g, { uid: 'u2', size: 'huge', stats: { life: 5 } }, 5, 0).reason
    === 'invalid_size');
check('template size mismatch blocked',
  placeCharm(g, { uid: 'u3', templateId: 'ember_shard', size: 'large' }, 5, 0).reason
    === 'invalid_size');
check('width 2 blocked',
  placeCharm(g, { uid: 'u4', size: 'small', width: 2, stats: { life: 5 } }, 5, 0).reason
    === 'invalid_size');
check('unknown stat blocked',
  placeCharm(g, { uid: 'u5', size: 'small', stats: { attack: 5 } }, 5, 0).reason
    === 'unknown_stat');
check('negative stat blocked',
  placeCharm(g, { uid: 'u6', size: 'small', stats: { life: -5 } }, 5, 0).reason
    === 'invalid_stats');
check('NaN stat blocked',
  placeCharm(g, { uid: 'u7', size: 'small', stats: { life: NaN } }, 5, 0).reason
    === 'invalid_stats');
check('forged huge stat blocked',
  placeCharm(g, { uid: 'u8', size: 'small', stats: { magicFind: 9999 } }, 5, 0).reason
    === 'stat_over_max');
check('unregistered template with size+stats rejected unchanged', (() => {
  const before = createGrid();
  const r = placeCharm(before,
    { uid: 'custom-1', templateId: 'nope', size: '중형', stats: { hp: 15, dropRate: 7 } }, 0, 0);
  const r2 = placeCharm(before,
    { uid: 'custom-2', size: '중형', stats: { hp: 15 } }, 0, 0);
  return !r.ok && r.reason === 'unknown_charm' && r.grid.placements.length === 0
    && !r2.ok && r2.reason === 'unknown_charm'
    && sumPassiveStats(r.grid).life === 0;
})());
check('resolveCharm catalog', resolveCharm('ember_shard').charm.stats.life === 12);
check('resolveCharm garbage', resolveCharm(42).ok === false
  && resolveCharm(undefined).ok === false);

// ── 제거 후 효과 잔존 없음 (닷 ACK) ───────────────────────────────
const statsBeforeRemove = sumPassiveStats(g);
const removed = removeCharm(g, 'heart-1');
check('remove by uid ok', removed.ok && removed.removed.uid === 'heart-1');
check('removed stats fully gone', (() => {
  const after = sumPassiveStats(removed.grid);
  return after.life === statsBeforeRemove.life - 45
    && after.allResist === statsBeforeRemove.allResist - 10;
})());
check('removed cells all freed',
  occupancyGrid(removed.grid)[1][2] === null
  && occupancyGrid(removed.grid)[2][2] === null
  && occupancyGrid(removed.grid)[3][2] === null
  && usedCellCount(removed.grid) === 3);
check('original grid untouched by remove',
  findPlacement(g, 'heart-1') !== null);
check('re-place after remove ok (unique freed)',
  placeCharm(removed.grid, { uid: 'heart-9', templateId: 'abyss_heart' }, 2, 1).ok);
check('remove again not_found',
  removeCharm(removed.grid, 'heart-1').reason === 'not_found');
check('remove unknown not_found',
  removeCharm(g, 'nope').reason === 'not_found');
check('remove empty cell', removeCharmAt(g, 5, 3).reason === 'empty_cell');
check('remove by cell of large body', (() => {
  const r = removeCharmAt(g, 2, 3);
  return r.ok && r.removed.uid === 'heart-1'
    && sumPassiveStats(r.grid).life === statsBeforeRemove.life - 45;
})());
check('remove by object uid', removeCharm(g, { uid: 'guard-1' }).ok);
check('remove invalid target', removeCharm(g, null).ok === false
  && removeCharmAt(g, 0.5, 0).ok === false);
check('clearGrid empties', clearGrid(g).placements.length === 0
  && eq(sumPassiveStats(clearGrid(g)), sumPassiveStats(createGrid())));

// ── 이동 ──────────────────────────────────────────────────────────
const moved = moveCharm(g, 'guard-1', 4, 2);
check('move ok', moved.ok && moved.placement.x === 4 && moved.placement.y === 2
  && eq(sumPassiveStats(moved.grid), statsBeforeRemove));
check('move onto own cells ok', moveCharm(g, 'heart-1', 2, 0).ok);
check('move into overlap blocked + unchanged', (() => {
  const r = moveCharm(g, 'guard-1', 2, 1);
  return !r.ok && r.reason === 'overlap' && JSON.stringify(r.grid) === before;
})());
check('move out of bounds blocked',
  moveCharm(g, 'heart-1', 2, 2).reason === 'out_of_bounds');
check('move unknown not_found', moveCharm(g, 'nope', 0, 0).reason === 'not_found');

// ── 자동 배치·빈자리 탐색 ─────────────────────────────────────────
let packed = createGrid();
for (let i = 0; i < 6; i += 1) {
  const r = autoPlace(packed, { uid: `big-${i}`, templateId: 'gilded_monolith' });
  check(`autoPlace large #${i}`, r.ok);
  packed = r.grid;
}
check('7th large has no column left',
  autoPlace(packed, { uid: 'big-6', templateId: 'gilded_monolith' }).reason
    === 'no_space');
for (let i = 0; i < 6; i += 1) {
  const r = autoPlace(packed, { uid: `small-${i}`, templateId: 'ember_shard' });
  check(`autoPlace small fills leftover #${i}`, r.ok && r.placement.y === 3);
  packed = r.grid;
}
check('packed 6 large + 6 small = 24 cells', usedCellCount(packed) === 24
  && freeCellCount(packed) === 0);
check('full grid autoPlace no_space',
  autoPlace(packed, { uid: 'extra', templateId: 'ember_shard' }).reason === 'no_space');
check('full grid findFirstFit null', findFirstFit(packed, 'small') === null);
check('findFirstFit invalid size null', findFirstFit(packed, 'huge') === null);
check('fragmented grid: large cannot fit, small can', (() => {
  // 각 열에 소형 2개씩 y=0,2 에 둬 연속 3칸을 없앤다.
  let frag = createGrid();
  for (let x = 0; x < GRID_WIDTH; x += 1) {
    frag = placeCharm(frag, { uid: `f-${x}-a`, templateId: 'ember_shard' }, x, 0).grid;
    frag = placeCharm(frag, { uid: `f-${x}-b`, templateId: 'tide_shard' }, x, 2).grid;
  }
  return findFirstFit(frag, 'large') === null
    && findFirstFit(frag, 'small') !== null
    && autoPlace(frag, { uid: 'frag-big', templateId: 'gilded_monolith' }).reason
      === 'no_space';
})());

// ── 패시브 합산 전 스탯 ───────────────────────────────────────────
let allStats = createGrid();
allStats = placeCharm(allStats, { uid: 'a1', templateId: 'fortune_shard' }, 0, 0).grid;
allStats = placeCharm(allStats, { uid: 'a2', templateId: 'sage_tablet' }, 1, 0).grid;
allStats = placeCharm(allStats, { uid: 'a3', templateId: 'storm_monolith' }, 2, 0).grid;
allStats = placeCharm(allStats, { uid: 'a4', templateId: 'merchant_tablet' }, 3, 0).grid;
check('all six stats summed', eq(sumPassiveStats(allStats), {
  life: 0, mana: 18 + 20, moveSpeed: 7 + 3, allResist: 8,
  goldFind: 5 + 20, magicFind: 5 + 6,
}));

// ── 드롭률 기존 보너스 합산 상한 (닷 ACK) ─────────────────────────
check('cap default constant', MAGIC_FIND_CAP === 200);
check('cap: charm only under cap', (() => {
  const r = cappedDropRate(allStats);
  return r.charmBonus === 11 && r.existingBonus === 0 && r.total === 11
    && r.capped === false && r.headroom === 189;
})());
check('cap: existing bonus added before cap', (() => {
  const r = cappedDropRate(allStats, 100);
  return r.totalBeforeCap === 111 && r.total === 111 && !r.capped;
})());
check('cap: combined over cap is capped', (() => {
  const r = cappedDropRate(allStats, 250);
  return r.totalBeforeCap === 261 && r.total === 200 && r.capped
    && r.headroom === 0;
})());
check('cap: existing alone over cap, charm adds nothing', (() => {
  const r = cappedDropRate(50, 300);
  return r.total === 200 && r.capped && r.charmBonus === 50;
})());
check('cap: breakdown object summed', (() => {
  const r = cappedDropRate(10, { gear: 30, achievement: 20, other: 5 });
  return r.existingBonus === 55 && r.total === 65;
})());
check('cap: totals object input', cappedDropRate({ magicFind: 40 }, 10).total === 50);
check('cap: custom cap', cappedDropRate(80, 80, 100).total === 100
  && cappedDropRate(80, 80, 100).capped);
check('cap: zero cap', cappedDropRate(80, 80, 0).total === 0);
check('cap: invalid cap falls back to default',
  cappedDropRate(80, 80, NaN).cap === MAGIC_FIND_CAP
  && cappedDropRate(80, 80, -5).cap === MAGIC_FIND_CAP);
check('cap: negative existing clamped', cappedDropRate(10, -50).total === 10
  && existingBonusOf({ gear: -10, achievement: 30 }) === 30
  && existingBonusOf('junk') === 0 && existingBonusOf(null) === 0);
check('cap: garbage input zero', cappedDropRate(null).total === 0
  && cappedDropRate('junk', 'junk').total === 0);
check('cappedMagicFind alias', cappedMagicFind(10, 10).total === 20);
check('effectivePassiveStats applies combined cap', (() => {
  const eff = effectivePassiveStats(allStats, { gear: 180, achievement: 30 });
  return eff.magicFind === 200 && eff.magicFindFromCharms === 11
    && eff.magicFindExisting === 210 && eff.magicFindBeforeCap === 221
    && eff.magicFindCapped === true && eff.mana === 38 && eff.goldFind === 25;
})());
check('effectivePassiveStats under cap keeps raw', (() => {
  const eff = effectivePassiveStats(allStats, 20);
  return eff.magicFind === 31 && eff.magicFindCapped === false;
})());
check('many magicFind charms still capped with existing', (() => {
  let mf = createGrid();
  for (let i = 0; i < 6; i += 1) {
    mf = placeCharm(mf, { uid: `mf-${i}`, templateId: 'gilded_monolith' }, i, 0).grid;
  }
  const raw = sumPassiveStats(mf).magicFind;
  return raw === 72 && cappedDropRate(mf, 150).total === 200
    && cappedDropRate(mf, 150).capped;
})());

// ── 손상 상태 정규화 (위조 반례) ──────────────────────────────────
const corrupt = {
  width: 99, height: 99,
  placements: [
    { uid: 'dup', templateId: 'ember_shard', x: 0, y: 0 },
    { uid: 'dup', templateId: 'ember_shard', x: 1, y: 0 },
    { uid: 'overlapper', templateId: 'guardian_tablet', x: 0, y: 0 },
    { uid: 'oob', templateId: 'gilded_monolith', x: 0, y: 2 },
    { uid: 'ghost', templateId: 'nope', x: 3, y: 0 },
    { uid: 'heart-a', templateId: 'abyss_heart', x: 4, y: 0 },
    { uid: 'heart-b', templateId: 'abyss_heart', x: 5, y: 0 },
    'junk',
    null,
  ],
};
check('sanitize keeps first valid only', (() => {
  const clean = sanitizeGrid(corrupt);
  return clean.width === GRID_WIDTH && clean.height === GRID_HEIGHT
    && eq(clean.placements.map((p) => p.uid), ['dup', 'heart-a']);
})());
check('corrupt stats not double counted',
  sumPassiveStats(corrupt).life === 12 + 45);
check('validateGrid reports corruption', (() => {
  const v = validateGrid(corrupt);
  const reasons = v.errors.map((e) => e.reason);
  return !v.ok && reasons.includes('duplicate_id') && reasons.includes('overlap')
    && reasons.includes('out_of_bounds') && reasons.includes('unknown_charm')
    && reasons.includes('duplicate_unique');
})());
check('validateGrid garbage', validateGrid(null).ok === false
  && validateGrid({}).ok === false && validateGrid('junk').ok === false);
check('garbage grid treated as empty',
  placeCharm(null, 'ember_shard', 0, 0).ok
  && sumPassiveStats(undefined).life === 0
  && listPlacements('junk').length === 0
  && removeCharm(null, 'x').ok === false);
check('place on corrupt grid uses sanitized base', (() => {
  const r = placeCharm(corrupt, { uid: 'new-1', templateId: 'tide_shard' }, 1, 0);
  return r.ok && r.grid.placements.length === 3
    && sumPassiveStats(r.grid).life === 12 + 45;
})());
check('input placements not mutated by sanitize', corrupt.placements.length === 9);

// ── 굴림 RNG 양쪽 호환 ────────────────────────────────────────────
function seqRng(values) {
  let i = 0;
  return () => values[i++ % values.length];
}
function seqRngObj(values) {
  let i = 0;
  return { next() { return values[i++ % values.length]; } };
}
const rolledFn = rollCharm(seqRng([0.1, 0.5, 0.25]));
const rolledObj = rollCharm(seqRngObj([0.1, 0.5, 0.25]));
check('roll without dropId is preview uid null', rolledFn.ok && rolledFn.charm.uid === null && rolledFn.charm.preview === true);
check('roll both rng forms identical', eq(rolledFn.charm, rolledObj.charm));
check('roll deterministic same sequence',
  eq(rollCharm(seqRng([0.9, 0.9, 0.9])).charm,
    rollCharm(seqRng([0.9, 0.9, 0.9])).charm));
check('roll size filter', rollCharm(seqRng([0, 0.5, 0.5]), { size: 'large' })
  .charm.height === 3);
check('roll invalid size blocked',
  rollCharm(seqRng([0.5]), { size: 'huge' }).reason === 'invalid_size');
check('roll invalid rng blocked',
  rollCharm(null).reason === 'invalid_rng'
  && rollCharm(42).reason === 'invalid_rng'
  && rollCharm(() => NaN).reason === 'invalid_rng'
  && rollCharm({ next: () => 'x' }).reason === 'invalid_rng');
check('roll custom uid kept',
  rollCharm(seqRng([0.1, 0.5, 0.5]), { uid: 'my-charm' }).charm.uid === 'my-charm');
check('rolled charm placeable + stats counted', (() => {
  const r = rollCharm(seqRng([0, 0.5, 0.5]), { uid: 'rolled-1', size: 'small' });
  const placed = placeCharm(createGrid(), r.charm, 0, 0);
  return placed.ok && sumPassiveStats(placed.grid).life === r.charm.stats.life;
})());
check('rngValue both forms + clamp',
  rngValue(() => 0.5) === 0.5 && rngValue({ next: () => 0.5 }) === 0.5
  && rngValue(() => 5) < 1 && rngValue(() => -1) === 0
  && rngValue(null) === null);

// ── 닷 #97: 영속 발급 ID 분리 · 미등록 거부 · 원자 이동 ──────────
check('makeCharmDropId', makeCharmDropId('save1', 3) === 'drop_save1_3'
  && makeCharmDropId('', 1) === null && makeCharmDropId('s', -1) === null
  && makeCharmDropId('s', 1.5) === null);
// 같은 소형 템플릿·같은 ID 난수, 생명력 10 vs 14 인 서로 다른 드롭
const dropA = rollCharm(seqRng([0, 0, 0.5]), { size: 'small' }).charm;
const dropB = rollCharm(seqRng([0, 0.9167, 0.5]), { size: 'small' }).charm;
check('dot counterexample rolls life 10 and 14 preview',
  dropA.templateId === 'ember_shard' && dropB.templateId === 'ember_shard'
  && dropA.stats.life === 10 && dropB.stats.life === 14
  && dropA.uid === null && dropB.uid === null && isPreviewCharm(dropA));
check('preview not placeable unchanged', (() => {
  const r1 = placeCharm(createGrid(), dropA, 0, 0);
  const r2 = autoPlace(createGrid(), dropB);
  return !r1.ok && r1.reason === 'preview_charm' && r1.grid.placements.length === 0
    && !r2.ok && r2.reason === 'preview_charm';
})());
const issuedA = assignDropId(dropA, makeCharmDropId('save1', 1));
const issuedB = assignDropId(dropB, makeCharmDropId('save1', 2));
check('issued drops both placeable no duplicate_id', (() => {
  let gg = placeCharm(createGrid(), issuedA.charm, 0, 0).grid;
  const r = placeCharm(gg, issuedB.charm, 1, 0);
  return issuedA.ok && issuedB.ok && hasDropId(issuedA.charm)
    && r.ok && sumPassiveStats(r.grid).life === 24;
})());
check('assignDropId conflict + invalid', (() => {
  const again = assignDropId(issuedA.charm, issuedA.charm.uid);
  const conflict = assignDropId(issuedA.charm, 'drop_other_9');
  return again.ok && again.reason === 'already_assigned'
    && !conflict.ok && conflict.reason === 'drop_id_conflict'
    && !assignDropId(dropA, '').ok && !assignDropId(dropA, null).ok;
})());
check('roll with issued dropId persistent placeable', (() => {
  const r = rollCharm(seqRng([0, 0, 0.5]), { size: 'small', dropId: 'drop_s_7' });
  return r.charm.uid === 'drop_s_7' && r.charm.preview === false
    && placeCharm(createGrid(), r.charm, 0, 0).ok;
})());
check('preview placement in saved grid sanitized + validate error', (() => {
  const corruptPreview = { placements: [{ ...dropA, x: 0, y: 0 }] };
  const v = validateGrid(corruptPreview);
  return sanitizeGrid(corruptPreview).placements.length === 0
    && sumPassiveStats(corruptPreview).life === 0
    && v.errors.some((e) => e.reason === 'preview_charm');
})());
check('unregistered in saved grid dropped', (() => {
  const bad = { placements: [{ uid: 'x1', templateId: 'nope', size: 'small', stats: { life: 99 }, x: 0, y: 0 }] };
  return sanitizeGrid(bad).placements.length === 0 && sumPassiveStats(bad).life === 0;
})());
// 가방 → 격자 원자 이동 + 저장/재접속 왕복
const bagState = { bag: [issuedA.charm, issuedB.charm], grid: createGrid() };
const movedState = transferCharmToGrid(bagState, issuedA.charm.uid, 0, 0);
check('transfer bag->grid atomic', movedState.ok
  && movedState.state.bag.length === 1
  && movedState.state.grid.placements.length === 1
  && bagState.bag.length === 2 && bagState.grid.placements.length === 0
  && validatePersistableState(movedState.state).ok);
check('transfer failures unchanged same state', (() => {
  const overlap = transferCharmToGrid(movedState.state, issuedB.charm.uid, 0, 0);
  const missing = transferCharmToGrid(movedState.state, 'drop_nope_1', 1, 0);
  const again = transferCharmToGrid(movedState.state, issuedA.charm.uid, 1, 0);
  return !overlap.ok && overlap.state === movedState.state
    && !missing.ok && missing.reason === 'not_in_bag' && missing.state === movedState.state
    && !again.ok && again.state === movedState.state;
})());
check('transfer unregistered/preview bag record rejected unchanged', (() => {
  const st = { bag: [{ uid: 'bad-1', templateId: 'nope', size: 'small', stats: { life: 5 } }, dropB], grid: createGrid() };
  const r = transferCharmToGrid(st, 'bad-1', 0, 0);
  return !r.ok && r.reason === 'invalid_persisted_state' && r.state === st
    && r.errors.some((e) => e.reason === 'unknown_charm')
    && !validatePersistableState(st).ok;
})());
check('save/reconnect roundtrip then transfer + no double', (() => {
  const revived = JSON.parse(JSON.stringify(movedState.state));
  const r = transferCharmToGrid(revived, issuedB.charm.uid, 1, 0);
  const revived2 = JSON.parse(JSON.stringify(r.state));
  const dup = transferCharmToGrid(revived2, issuedB.charm.uid, 2, 0);
  return r.ok && sumPassiveStats(r.state.grid).life === 24
    && validatePersistableState(revived2).ok
    && !dup.ok && dup.state === revived2;
})());
check('return to bag atomic + duplicate blocked', (() => {
  const r = returnCharmToBag(movedState.state, issuedA.charm.uid);
  const dup = returnCharmToBag(r.state, issuedA.charm.uid);
  return r.ok && r.state.bag.length === 2 && r.state.grid.placements.length === 0
    && validatePersistableState(r.state).ok && !dup.ok && dup.state === r.state;
})());
check('validatePersistableState bag+grid same uid blocked', (() => {
  const st = { bag: [issuedA.charm], grid: movedState.state.grid };
  return !validatePersistableState(st).ok;
})());


// ── 닷 #97 재검수: 발급 ID 없는 템플릿 이름 거부 ───────────────────
check('dot: template-only bag fails persistable validation', (() => {
  const st = { bag: [{ templateId: 'ember_shard' }], grid: createGrid() };
  const v = validatePersistableState(st);
  return !v.ok && v.errors.some((e) => e.where === 'bag'
    && e.reason === 'missing_drop_id');
})());
check('dot: template name cannot transfer to grid, state preserved', (() => {
  const st = { bag: [{ templateId: 'ember_shard' }], grid: createGrid() };
  const byName = transferCharmToGrid(st, 'ember_shard', 0, 0);
  const byRecord = transferCharmToGrid(st, { templateId: 'ember_shard' }, 0, 0);
  return !byName.ok && byName.state === st
    && !byRecord.ok && byRecord.state === st
    && st.bag.length === 1 && st.grid.placements.length === 0;
})());
check('dot: template name cannot move even from valid issued bag', (() => {
  const st = { bag: [issuedA.charm], grid: createGrid() };
  const r = transferCharmToGrid(st, 'ember_shard', 0, 0);
  return validatePersistableState(st).ok && !r.ok
    && r.reason === 'invalid_drop_id' && r.state === st;
})());
check('issued record strictness variants', (() => {
  const cases = [
    [{ templateId: 'ember_shard' }, 'missing_drop_id'],
    [{ id: 'ember_shard' }, 'missing_drop_id'],
    ['ember_shard', 'invalid_record'],
    [{ uid: 'ember_shard', templateId: 'ember_shard' }, 'invalid_drop_id'],
    [{ uid: 'tide_shard', templateId: 'ember_shard' }, 'invalid_drop_id'],
    [{ uid: 'drop_s_1', dropId: 'drop_s_2', templateId: 'ember_shard' },
      'drop_id_conflict'],
    [{ uid: 7, templateId: 'ember_shard' }, 'invalid_drop_id'],
    [{ uid: 'drop_s_1' }, 'missing_template_id'],
    [{ uid: 'drop_s_1', templateId: 'nope' }, 'unknown_charm'],
    [{ ...dropA, uid: 'drop_s_1', dropId: 'drop_s_1' }, 'preview_charm'],
  ];
  return cases.every(([raw, reason]) => {
    const v = validatePersistableState({ bag: [raw], grid: createGrid() });
    return !v.ok && v.errors.some((e) => e.reason === reason)
      && !isIssuedCharmRecord(raw) && !hasDropId(raw);
  });
})());
check('issued record accepted forms', (() => {
  const a = { uid: 'drop_s_1', templateId: 'ember_shard' };
  const b = { dropId: 'drop_s_2', templateId: 'tide_shard', stats: { mana: 9 } };
  return isIssuedCharmRecord(a) && isIssuedCharmRecord(b)
    && issuedIdOf(a) === 'drop_s_1' && issuedIdOf(b) === 'drop_s_2'
    && issuedIdOf({ templateId: 'ember_shard' }) === null
    && validatePersistableState({ bag: [a, b], grid: createGrid() }).ok;
})());
check('template-only grid placement fails persistable validation', (() => {
  const st = {
    bag: [],
    grid: { placements: [{ templateId: 'ember_shard', x: 0, y: 0 }] },
  };
  const v = validatePersistableState(st);
  return !v.ok && v.errors.some((e) => e.where === 'grid'
    && e.reason === 'missing_drop_id');
})());
check('preview compat separated from persistent', (() => {
  const compat = resolveCharm('ember_shard');
  const previewRec = resolveCharm({ templateId: 'ember_shard' });
  const assigned = assignDropId({ templateId: 'ember_shard' }, 'drop_s_9');
  return compat.ok && compat.charm.issued === false
    && compat.charm.persistent === false
    && placeCharm(createGrid(), 'ember_shard', 0, 0).ok
    && previewRec.ok && previewRec.charm.preview === true
    && previewRec.charm.uid === null
    && !placeCharm(createGrid(), { templateId: 'ember_shard' }, 0, 0).ok
    && assigned.ok && isIssuedCharmRecord(assigned.charm)
    && !assignDropId(dropA, 'ember_shard').ok;
})());

// ── 닷 #97 재검수: 손상 저장본 이동 시 원본 보존 ──────────────────
const oobState = {
  bag: [issuedB.charm],
  grid: {
    width: GRID_WIDTH, height: GRID_HEIGHT,
    placements: [
      { ...issuedA.charm, x: 0, y: 0 },
      { uid: 'drop_s_99', dropId: 'drop_s_99', templateId: 'tide_shard', x: 9, y: 0 },
    ],
  },
};
check('dot: oob saved grid fails validation', (() => {
  const v = validatePersistableState(oobState);
  return !v.ok && v.errors.some((e) => e.reason === 'out_of_bounds'
    && e.uid === 'drop_s_99');
})());
check('dot: transfer from oob state fails, original preserved', (() => {
  const r = transferCharmToGrid(oobState, issuedB.charm.uid, 1, 0);
  return !r.ok && r.reason === 'invalid_persisted_state' && r.state === oobState
    && r.state.grid.placements.length === 2
    && r.state.grid.placements.some((pl) => pl.uid === 'drop_s_99')
    && r.state.bag.length === 1;
})());
check('dot: return/move from oob state fail, original preserved', (() => {
  const ret = returnCharmToBag(oobState, issuedA.charm.uid);
  const mov = movePersistedCharm(oobState, issuedA.charm.uid, 1, 0);
  const movOob = movePersistedCharm(oobState, 'drop_s_99', 1, 0);
  return !ret.ok && ret.state === oobState
    && !mov.ok && mov.state === oobState
    && !movOob.ok && movOob.state === oobState
    && oobState.grid.placements.length === 2;
})());
check('dot: moveCharm on oob grid fails, original grid preserved', (() => {
  const r = moveCharm(oobState.grid, issuedA.charm.uid, 1, 0);
  return !r.ok && r.reason === 'invalid_grid' && r.grid === oobState.grid
    && r.grid.placements.some((pl) => pl.uid === 'drop_s_99');
})());
check('movePersistedCharm valid state moves + roundtrip', (() => {
  const st = JSON.parse(JSON.stringify(movedState.state));
  const r = movePersistedCharm(st, issuedA.charm.uid, 3, 2);
  const byName = movePersistedCharm(st, 'ember_shard', 1, 0);
  return r.ok && r.placement.x === 3 && r.placement.y === 2
    && validatePersistableState(r.state).ok
    && !byName.ok && byName.state === st;
})());
check('explicit recovery drops oob + template-only with report', (() => {
  const st = {
    bag: [{ templateId: 'ember_shard' }, issuedB.charm],
    grid: oobState.grid,
  };
  const rec = recoverPersistableState(st);
  const reasons = rec.dropped.map((d) => d.reason);
  const after = transferCharmToGrid(rec.state, issuedB.charm.uid, 1, 0);
  return rec.ok && rec.reason === 'recovered'
    && reasons.includes('missing_drop_id') && reasons.includes('out_of_bounds')
    && rec.dropped.length === 2
    && validatePersistableState(rec.state).ok
    && rec.state.grid.placements.map((pl) => pl.uid).join() === issuedA.charm.uid
    && after.ok && sumPassiveStats(after.state.grid).life === 24
    && st.bag.length === 2 && st.grid.placements.length === 2;
})());
check('recovery of valid state drops nothing', (() => {
  const rec = recoverPersistableState(movedState.state);
  return rec.ok && rec.dropped.length === 0
    && validatePersistableState(rec.state).ok
    && recoverPersistableState(null).ok === false
    && recoverPersistableState({ bag: 'junk' }).ok === false;
})());
check('recovery reports duplicate/overlap/unique drops', (() => {
  const st = {
    bag: [issuedA.charm, issuedA.charm],
    grid: {
      placements: [
        { uid: 'drop_h_1', dropId: 'drop_h_1', templateId: 'abyss_heart', x: 0, y: 0 },
        { uid: 'drop_h_2', dropId: 'drop_h_2', templateId: 'abyss_heart', x: 1, y: 0 },
        { uid: 'drop_t_1', dropId: 'drop_t_1', templateId: 'tide_shard', x: 0, y: 1 },
      ],
    },
  };
  const rec = recoverPersistableState(st);
  const reasons = rec.dropped.map((d) => d.reason);
  return rec.ok && reasons.includes('duplicate_id')
    && reasons.includes('duplicate_unique') && reasons.includes('overlap')
    && validatePersistableState(rec.state).ok;
})());


console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
