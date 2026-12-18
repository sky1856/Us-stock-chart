// loot_drop_table.js 단위 테스트 (MUSE, 블록 W) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_loot_drop_table_test.js
import {
  MONSTER_RANKS, DROP_GRADES, GRADE_RANK,
  MF_MIN, MF_MAX, MF_SCOPE, BASE_GRADE_CHANCES,
  TREASURE_CLASSES, RANK_DROP_PROFILE, CONSUME_METHODS,
  normalizeRank, normalizeMagicFind, effectiveMagicFind,
  gradeChances, gradeForRoll,
  getTreasureClass, listTreasureClasses, nodropChance, independentChances,
  createSeededRng, createLootState, generateDropForKill, consumeDrop,
  normalizeConsumeMethod, compareMagicFindSameSeed, validateLootDropTableData,
} from '../src/rpg/loot_drop_table.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const approx = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// 데이터/테이블
check('data valid', validateLootDropTableData().length === 0);
check('tc 8', TREASURE_CLASSES.length === 8 && listTreasureClasses().length === 8);
check('tc acts 1-4 each 2', [1, 2, 3, 4].every(
  (act) => TREASURE_CLASSES.filter((t) => t.act === act).length === 2));
check('tc lookup', getTreasureClass('tc_act4_throne').act === 4
  && getTreasureClass('nope') === null && getTreasureClass(null) === null);
check('ranks', MONSTER_RANKS.join(',') === 'normal,champion,unique,act_boss');
check('rank aliases', normalizeRank('챔피언') === 'champion'
  && normalizeRank('액트보스') === 'act_boss' && normalizeRank('boss') === 'act_boss'
  && normalizeRank('mythic') === null && normalizeRank(3) === null);
check('picks by rank', RANK_DROP_PROFILE.normal.picks === 1
  && RANK_DROP_PROFILE.champion.picks === 2
  && RANK_DROP_PROFILE.unique.picks === 3
  && RANK_DROP_PROFILE.act_boss.picks === 5);
check('nodrop decreases by rank', nodropChance('tc_act1_field', 'normal')
  > nodropChance('tc_act1_field', 'champion')
  && nodropChance('tc_act1_field', 'champion') > nodropChance('tc_act1_field', 'unique')
  && nodropChance('tc_act1_field', 'act_boss') === 0);
check('nodrop unknown null', nodropChance('nope', 'normal') === null
  && nodropChance('tc_act1_field', 'nope') === null);

// MF 범위 명시 + 클램프
check('mf range constants', MF_MIN === 0 && MF_MAX === 1000);
check('mf scope grade only', MF_SCOPE.summary === 'grade_weights_only'
  && MF_SCOPE.affects.includes('equipment_grade_chance')
  && MF_SCOPE.doesNotAffect.includes('drop_count')
  && MF_SCOPE.doesNotAffect.includes('rune_chance')
  && MF_SCOPE.doesNotAffect.includes('nodrop_chance'));
check('mf default 0', normalizeMagicFind(undefined).applied === 0
  && normalizeMagicFind(null).applied === 0);
check('mf clamp high', (() => {
  const m = normalizeMagicFind(5000);
  return m.applied === 1000 && m.clamped === true && m.input === 5000;
})());
check('mf clamp negative', normalizeMagicFind(-50).applied === 0
  && normalizeMagicFind(-50).clamped === true);
check('mf invalid null', normalizeMagicFind(NaN) === null
  && normalizeMagicFind('300') === null && normalizeMagicFind(Infinity) === null
  && normalizeMagicFind({}) === null);

// MF 점감 수식 (디아2식)
check('eff mf 0', (() => {
  const e = effectiveMagicFind(0);
  return e.magic === 0 && e.rare === 0 && e.set === 0 && e.unique === 0;
})());
check('eff mf formula', approx(effectiveMagicFind(250).unique, 125)
  && approx(effectiveMagicFind(500).set, 250)
  && approx(effectiveMagicFind(600).rare, 300)
  && effectiveMagicFind(300).magic === 300);
check('eff mf diminishing order', (() => {
  const e = effectiveMagicFind(1000);
  return e.magic > e.rare && e.rare > e.set && e.set > e.unique && e.unique < 250;
})());
check('eff mf invalid null', effectiveMagicFind('x') === null);

// 등급 확률: 합 1, MF 단조, 상한
for (const rank of MONSTER_RANKS) {
  for (const mf of [0, 50, 300, 1000, 99999]) {
    const c = gradeChances(rank, mf);
    check(`grade sum ${rank} mf${mf}`,
      approx(DROP_GRADES.reduce((s, g) => s + c[g], 0), 1, 1e-9)
      && DROP_GRADES.every((g) => c[g] >= 0 && c[g] <= 1));
  }
  check(`mf shifts grade ${rank}`,
    gradeChances(rank, 1000).normal < gradeChances(rank, 0).normal
    && gradeChances(rank, 1000).unique > gradeChances(rank, 0).unique
    && gradeChances(rank, 300).rare > gradeChances(rank, 0).rare);
  check(`base chances mf0 ${rank}`, approx(
    gradeChances(rank, 0).unique, BASE_GRADE_CHANCES[rank].unique));
}
check('grade chances invalid null', gradeChances('nope', 0) === null
  && gradeChances('normal', NaN) === null);
check('boss better grades than normal',
  gradeChances('act_boss', 0).unique > gradeChances('normal', 0).unique
  && gradeChances('act_boss', 0).normal < gradeChances('normal', 0).normal);

// 같은 난수에서 MF 상향 시 등급 강등 없음 (단조 임계값)
let monotonic = true;
for (const rank of MONSTER_RANKS) {
  for (let i = 0; i < 1000; i += 1) {
    const u = i / 1000;
    const lo = GRADE_RANK[gradeForRoll(rank, 0, u)];
    const mid = GRADE_RANK[gradeForRoll(rank, 300, u)];
    const hi = GRADE_RANK[gradeForRoll(rank, 1000, u)];
    if (!(lo <= mid && mid <= hi)) monotonic = false;
  }
}
check('grade monotonic same roll', monotonic);
check('gradeForRoll invalid', gradeForRoll('normal', 0, NaN) === null
  && gradeForRoll('nope', 0, 0.5) === null);

// 독립 드롭 확률: 등급 배율만, MF 인자 없음
check('independent scales by rank',
  independentChances('tc_act4_throne', 'act_boss').rune
    > independentChances('tc_act4_throne', 'normal').rune
  && independentChances('tc_act4_throne', 'normal').potion
    < independentChances('tc_act4_throne', 'unique').potion);
check('independent capped', Object.values(
  independentChances('tc_act4_throne', 'act_boss')).every((p) => p <= 0.6));
check('independent unknown null', independentChances('nope', 'normal') === null);

// 결정론 RNG
check('seeded rng deterministic', (() => {
  const a = createSeededRng('seed-1'); const b = createSeededRng('seed-1');
  return [a(), a(), a()].join() === [b(), b(), b()].join();
})());
check('seeded rng range', (() => {
  const r = createSeededRng(42);
  for (let i = 0; i < 1000; i += 1) { const v = r(); if (!(v >= 0 && v < 1)) return false; }
  return true;
})());

// 처치 ID당 드롭 1회 (멱등 생성)
const s0 = createLootState();
const kill = { killId: 'kill-1', rank: 'act_boss', treasureClassId: 'tc_act4_throne', magicFind: 300 };
const g1 = generateDropForKill(s0, kill, { seed: 'w-seed' });
check('generate ok boss drops', g1.ok && !g1.duplicate && g1.drops.length >= 5
  && g1.state !== s0 && g1.state.generatedKillIds.join() === 'kill-1');
check('drops have ids/status', g1.drops.every((d) => d.dropId.startsWith('drop:kill-1:')
  && d.killId === 'kill-1' && d.status === 'available' && d.consumedBy === null));
check('drop ids unique', new Set(g1.drops.map((d) => d.dropId)).size === g1.drops.length);
check('input state unchanged', s0.drops.length === 0 && s0.generatedKillIds.length === 0);

// 같은 killId 재호출: MF/등급 바꿔도 재굴림 없음, 난수 미소비, state 동일 참조
let dupRngCalls = 0;
const gDup = generateDropForKill(g1.state,
  { killId: 'kill-1', rank: 'normal', treasureClassId: 'tc_act1_field', magicFind: 1000 },
  { rng: () => { dupRngCalls += 1; return 0; } });
check('duplicate kill no reroll', gDup.ok && gDup.duplicate
  && gDup.reason === 'already_generated' && gDup.state === g1.state
  && gDup.drops.length === g1.drops.length && dupRngCalls === 0
  && gDup.drops[0].dropId === g1.drops[0].dropId);

// 저장→재로딩 후 같은 killId 재시도도 멱등
const reloaded = JSON.parse(JSON.stringify(g1.state));
const gReload = generateDropForKill(reloaded, kill, { seed: 'other-seed' });
check('duplicate kill after reload', gReload.duplicate && gReload.state === reloaded
  && gReload.drops.length === g1.drops.length);

// 드롭 0개 처치도 기록되어 재굴림 불가 (nodrop 강제 rng: 픽 전부 nodrop 구간,
// 독립 굴림 전부 실패)
const zeroRngValues = [0, 0.99, 0.99, 0.99, 0.99];
let zi = 0;
const gZero = generateDropForKill(createLootState(),
  { killId: 'kill-zero', rank: 'normal', treasureClassId: 'tc_act1_field' },
  { rng: () => zeroRngValues[zi++] });
check('zero drop kill recorded', gZero.ok && gZero.drops.length === 0
  && gZero.state.generatedKillIds.join() === 'kill-zero');
let zeroRetryCalls = 0;
const gZeroRetry = generateDropForKill(gZero.state,
  { killId: 'kill-zero', rank: 'act_boss', treasureClassId: 'tc_act4_throne', magicFind: 1000 },
  { rng: () => { zeroRetryCalls += 1; return 0; } });
check('zero drop no reroll', gZeroRetry.duplicate && gZeroRetry.drops.length === 0
  && zeroRetryCalls === 0);

// 같은 드롭 ID 소비: 수동/자동분해/펫 중 먼저 소비한 경로만 아이템 수령
check('consume methods', CONSUME_METHODS.join(',') === 'manual_pickup,auto_dismantle,pet_loot'
  && normalizeConsumeMethod('펫루팅') === 'pet_loot'
  && normalizeConsumeMethod('자동분해') === 'auto_dismantle'
  && normalizeConsumeMethod('sell') === null);
const targetId = g1.drops[0].dropId;
const c1 = consumeDrop(g1.state, { dropId: targetId, method: 'pet_loot' });
check('first consume gets item', c1.ok && !c1.duplicate && c1.item.dropId === targetId
  && c1.item.status === 'consumed' && c1.consumedBy === 'pet_loot'
  && c1.state !== g1.state && c1.state.consumedDropIds.join() === targetId);
for (const method of ['manual_pickup', 'auto_dismantle', 'pet_loot']) {
  const again = consumeDrop(c1.state, { dropId: targetId, method });
  check(`second consume blocked ${method}`, again.ok && again.duplicate
    && again.reason === 'already_consumed' && again.item === null
    && again.consumedBy === 'pet_loot' && again.state === c1.state);
}
// 재로딩 후 소비 재시도도 차단
const cReload = consumeDrop(JSON.parse(JSON.stringify(c1.state)),
  { dropId: targetId, method: 'manual_pickup' });
check('consume blocked after reload', cReload.duplicate && cReload.item === null);
// 다른 드롭은 정상 소비 가능
const c2 = consumeDrop(c1.state, { dropId: g1.drops[1].dropId, method: 'manual_pickup' });
check('other drop consumable', c2.ok && c2.item.dropId === g1.drops[1].dropId
  && c2.state.consumedDropIds.length === 2);
// 원본 state 무변경
check('consume input unchanged',
  g1.state.drops[0].status === 'available' && g1.state.consumedDropIds.length === 0);

// 소비 거부 케이스
check('consume unknown drop', (() => {
  const r = consumeDrop(g1.state, { dropId: 'drop:nope:0', method: 'manual_pickup' });
  return !r.ok && r.reason === 'unknown_drop_id' && r.state === g1.state && r.item === null;
})());
check('consume unknown method', !consumeDrop(g1.state,
  { dropId: targetId, method: 'sell' }).ok);
check('consume missing id', consumeDrop(g1.state, { method: 'pet_loot' }).reason
  === 'missing_drop_id');
check('consume invalid request', !consumeDrop(g1.state, null).ok);

// 생성 거부 케이스: state 동일 참조, 부분 드롭 없음
const badKills = [
  ['missing kill id', { rank: 'normal', treasureClassId: 'tc_act1_field' }, 'missing_kill_id'],
  ['blank kill id', { killId: '  ', rank: 'normal', treasureClassId: 'tc_act1_field' }, 'missing_kill_id'],
  ['numeric kill id', { killId: 7, rank: 'normal', treasureClassId: 'tc_act1_field' }, 'missing_kill_id'],
  ['unknown rank', { killId: 'k', rank: 'mythic', treasureClassId: 'tc_act1_field' }, 'unknown_rank'],
  ['unknown tc', { killId: 'k', rank: 'normal', treasureClassId: 'tc_nope' }, 'unknown_treasure_class'],
  ['bad act', { killId: 'k', rank: 'normal', act: 9 }, 'unknown_treasure_class'],
  ['nan mf', { killId: 'k', rank: 'normal', treasureClassId: 'tc_act1_field', magicFind: NaN }, 'invalid_magic_find'],
  ['string mf', { killId: 'k', rank: 'normal', treasureClassId: 'tc_act1_field', magicFind: '300' }, 'invalid_magic_find'],
];
for (const [name, badKill, reason] of badKills) {
  const base = createLootState();
  const r = generateDropForKill(base, badKill, { seed: 'x' });
  check(`generate reject ${name}`, !r.ok && r.reason === reason && r.state === base
    && r.drops.length === 0);
}
check('generate missing rng/seed', (() => {
  const base = createLootState();
  const r = generateDropForKill(base,
    { killId: 'k', rank: 'normal', treasureClassId: 'tc_act1_field' });
  return !r.ok && r.reason === 'missing_rng' && r.state === base;
})());
check('generate invalid rng atomic', (() => {
  const base = createLootState();
  let calls = 0;
  const r = generateDropForKill(base,
    { killId: 'k', rank: 'act_boss', treasureClassId: 'tc_act4_throne' },
    { rng: () => { calls += 1; return calls < 3 ? 0.5 : NaN; } });
  return !r.ok && r.reason === 'invalid_rng' && r.state === base && r.drops.length === 0;
})());
check('generate rng object form', generateDropForKill(createLootState(),
  { killId: 'k-obj', rank: 'unique', act: 2 },
  { rng: { next: createSeededRng('obj') } }).ok);
check('generate act shortcut', (() => {
  const r = generateDropForKill(createLootState(),
    { killId: 'k-act', rank: 'champion', act: 3 }, { seed: 'act' });
  return r.ok && r.drops.every((d) => d.treasureClassId === 'tc_act3_jungle');
})());
check('mf clamped reported', (() => {
  const r = generateDropForKill(createLootState(),
    { killId: 'k-mf', rank: 'normal', treasureClassId: 'tc_act1_field', magicFind: 5000 },
    { seed: 'mf' });
  return r.ok && r.magicFind.applied === 1000 && r.magicFind.clamped === true;
})());

// 손상 state 거부 (생성/소비 공통, 0으로 덮지 않음)
const corruptStates = [
  ['null state', null],
  ['drops not array', { drops: {}, generatedKillIds: [], consumedDropIds: [] }],
  ['duplicate kill ids', { drops: [], generatedKillIds: ['a', 'a'], consumedDropIds: [] }],
  ['duplicate drop ids', {
    drops: [
      { dropId: 'd1', killId: 'a', status: 'available', consumedBy: null },
      { dropId: 'd1', killId: 'a', status: 'available', consumedBy: null },
    ],
    generatedKillIds: ['a'], consumedDropIds: [],
  }],
  ['drop kill not generated', {
    drops: [{ dropId: 'd1', killId: 'ghost', status: 'available', consumedBy: null }],
    generatedKillIds: [], consumedDropIds: [],
  }],
  ['consumed ledger mismatch', {
    drops: [{ dropId: 'd1', killId: 'a', status: 'consumed', consumedBy: 'pet_loot' }],
    generatedKillIds: ['a'], consumedDropIds: [],
  }],
  ['consumed bad method', {
    drops: [{ dropId: 'd1', killId: 'a', status: 'consumed', consumedBy: 'sell' }],
    generatedKillIds: ['a'], consumedDropIds: ['d1'],
  }],
];
for (const [name, badState] of corruptStates) {
  const r = generateDropForKill(badState,
    { killId: 'new', rank: 'normal', treasureClassId: 'tc_act1_field' }, { seed: 'x' });
  check(`corrupt state generate ${name}`, !r.ok && r.state === badState);
  const c = consumeDrop(badState, { dropId: 'd1', method: 'manual_pickup' });
  check(`corrupt state consume ${name}`, !c.ok && c.state === badState && c.item === null);
}

// 같은 시드 MF 비교 (DOT): 개수·종류·독립 동일, 등급만 상향
const cmp = compareMagicFindSameSeed({
  seed: 'compare-1', trials: 2000, rank: 'unique',
  treasureClassId: 'tc_act3_temple', magicFind: 300,
});
check('compare ok', cmp.ok && cmp.scope === 'grade_weights_only'
  && cmp.mfRange.min === 0 && cmp.mfRange.max === 1000 && cmp.trials === 2000);
check('compare total count equal', cmp.totalCountEqual
  && cmp.baseline.totalDrops === cmp.boosted.totalDrops && cmp.baseline.totalDrops > 0);
check('compare kinds equal', cmp.kindsEqual);
check('compare independent equal', cmp.independentEqual
  && cmp.baseline.independent.rune === cmp.boosted.independent.rune
  && cmp.baseline.independent.potion === cmp.boosted.independent.potion);
check('compare grades shifted up',
  cmp.boosted.byGrade.normal < cmp.baseline.byGrade.normal
  && cmp.boosted.byGrade.unique >= cmp.baseline.byGrade.unique
  && cmp.boosted.byGrade.rare + cmp.boosted.byGrade.set + cmp.boosted.byGrade.unique
    > cmp.baseline.byGrade.rare + cmp.baseline.byGrade.set + cmp.baseline.byGrade.unique);
check('compare equipment equal', cmp.baseline.equipment === cmp.boosted.equipment);
check('compare no drop ids', !JSON.stringify(cmp).includes('drop:'));
check('compare deterministic', JSON.stringify(compareMagicFindSameSeed({
  seed: 'compare-1', trials: 2000, rank: 'unique',
  treasureClassId: 'tc_act3_temple', magicFind: 300,
})) === JSON.stringify(cmp));
check('compare invalid options', !compareMagicFindSameSeed({ trials: 10 }).ok
  && !compareMagicFindSameSeed({ seed: 'x', trials: 0 }).ok
  && !compareMagicFindSameSeed({ seed: 'x', trials: 10, rank: 'nope' }).ok
  && !compareMagicFindSameSeed({ seed: 'x', trials: 10, magicFind: NaN }).ok);
// MF 1000에서도 총량 불변
const cmpMax = compareMagicFindSameSeed({
  seed: 'compare-max', trials: 1000, rank: 'normal',
  treasureClassId: 'tc_act1_field', magicFind: 1000,
});
check('compare mf1000 count equal', cmpMax.totalCountEqual && cmpMax.independentEqual
  && cmpMax.boosted.byGrade.normal < cmpMax.baseline.byGrade.normal);

// 독립 드롭 실제 발생 + 종류 확인 (보스 다회 굴림 집계)
const bossCmp = compareMagicFindSameSeed({
  seed: 'boss-loot', trials: 500, rank: 'act_boss',
  treasureClassId: 'tc_act4_throne', magicFind: 0,
});
check('independent drops occur', bossCmp.baseline.independent.rune > 0
  && bossCmp.baseline.independent.gem > 0
  && bossCmp.baseline.independent.charm > 0
  && bossCmp.baseline.independent.potion > 0);
check('boss equipment per kill near picks',
  bossCmp.baseline.equipment === 500 * RANK_DROP_PROFILE.act_boss.picks);

// 연속 처치 누적: killId 다르면 각각 생성, state 원장 누적
let acc = createLootState();
for (let i = 0; i < 20; i += 1) {
  const r = generateDropForKill(acc,
    { killId: `acc-${i}`, rank: 'champion', treasureClassId: 'tc_act2_tomb', magicFind: 150 },
    { seed: `acc-seed-${i}` });
  if (!r.ok) check(`accumulate ${i}`, false);
  acc = r.state;
}
check('accumulated ledger', acc.generatedKillIds.length === 20
  && new Set(acc.drops.map((d) => d.dropId)).size === acc.drops.length
  && acc.drops.every((d) => acc.generatedKillIds.includes(d.killId)));

console.log(`\n${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
