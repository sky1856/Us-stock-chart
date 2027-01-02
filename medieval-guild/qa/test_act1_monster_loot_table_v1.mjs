// test_act1_monster_loot_table_v1.mjs — Node 단독 실행:
// node medieval-guild/qa/test_act1_monster_loot_table_v1.mjs
import { readFileSync } from 'node:fs';
import {
  BLOCK_META, MONSTER_DEFS, PITY, EVENT_KEY_MAX_LENGTH, isValidEventKey,
  createLootState, expectedLoot, getMonsterDef, listMonsterIds,
  rollLoot, rollMonsterLoot,
} from '../src/rpg/act1_monster_loot_table_v1.mjs';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log('FAIL:', name); }
}
const qtyOf = (loot, id) => loot.materials
  .filter((m) => m.id === id).reduce((s, m) => s + m.qty, 0);
const totalsOf = (loots) => ({
  iron: loots.reduce((s, l) => s + qtyOf(l, 'iron'), 0),
  leather: loots.reduce((s, l) => s + qtyOf(l, 'leather'), 0),
  gold: loots.reduce((s, l) => s + l.gold, 0),
});
const meetsPity = (t) => t.iron >= 8 && t.leather >= 4 && t.gold >= 150;
const eqArr = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- 메타/테이블 ----------
check('BLOCK_META 동결', Object.isFrozen(BLOCK_META));
check('MONSTER_DEFS 동결(중첩 포함)', Object.isFrozen(MONSTER_DEFS)
  && MONSTER_DEFS.every((d) => Object.isFrozen(d) && Object.isFrozen(d.gold)
    && Object.isFrozen(d.drops) && d.drops.every((x) => Object.isFrozen(x) && Object.isFrozen(x.qty))));
check('PITY 동결+명세', Object.isFrozen(PITY) && PITY.windowKills === 20
  && PITY.minimums.iron === 8 && PITY.minimums.leather === 4 && PITY.minimums.gold === 150);
check('몬스터 4종 id', JSON.stringify(listMonsterIds()) === JSON.stringify(
  ['wild_dog', 'ash_slime', 'field_bandit', 'enemy_scout_captain_small']));
check('몬스터 4종 이름', JSON.stringify(MONSTER_DEFS.map((d) => d.nameKo)) === JSON.stringify(
  ['들개', '잿빛 슬라임', '들판 도적', '소형 적 정찰대장']));
check('테이블 수치 유효', MONSTER_DEFS.every((d) => d.gold[0] >= 0 && d.gold[0] <= d.gold[1]
  && d.drops.every((x) => x.chance > 0 && x.chance <= 1 && x.qty[0] >= 1 && x.qty[0] <= x.qty[1])));
check('getMonsterDef', getMonsterDef('wild_dog').nameKo === '들개' && getMonsterDef('nope') === null
  && getMonsterDef('__proto__') === null && getMonsterDef(42) === null);
const evCaptain = expectedLoot('enemy_scout_captain_small');
check('expectedLoot 정찰대장', evCaptain.gold === 47.5 && evCaptain.materials.iron === 2.5
  && evCaptain.materials.leather === 1.5 && expectedLoot('nope') === null);

// ---------- 단발 굴림(결정론/범위) ----------
const s1a = rollLoot({ monsterId: 'field_bandit', seed: 42, rollIndex: 7 });
const s1b = rollLoot({ monsterId: 'field_bandit', seed: 42, rollIndex: 7 });
check('단발 결정론 동일', s1a.ok && JSON.stringify(s1a) === JSON.stringify(s1b));
check('단발 seed 문자열 결정론', JSON.stringify(rollLoot({ monsterId: 'wild_dog', seed: 'act1', rollIndex: 0 }))
  === JSON.stringify(rollLoot({ monsterId: 'wild_dog', seed: 'act1', rollIndex: 0 })));
let rangeOk = true;
let captainFloorOk = true;
for (let i = 0; i < 2000; i += 1) {
  for (const def of MONSTER_DEFS) {
    const r = rollLoot({ monsterId: def.id, seed: 99, rollIndex: i });
    if (!r.ok || r.loot.gold < def.gold[0] || r.loot.gold > def.gold[1]
      || !Number.isInteger(r.loot.gold)) rangeOk = false;
    for (const m of r.loot.materials) {
      const drop = def.drops.find((x) => x.id === m.id);
      if (!drop || !Number.isInteger(m.qty) || m.qty < drop.qty[0] || m.qty > drop.qty[1]) rangeOk = false;
    }
    if (def.id === 'enemy_scout_captain_small'
      && (qtyOf(r.loot, 'iron') < 2 || qtyOf(r.loot, 'leather') < 1 || r.loot.gold < 35)) {
      captainFloorOk = false;
    }
  }
}
check('단발 8000회 골드/수량 범위', rangeOk);
check('정찰대장 하한(철2/가죽1/35G)', captainFloorOk);

// 분포 sanity (결정론이라 재실행해도 동일, 밴드는 이론값 기준 여유)
let banditGold = 0; let banditIron = 0; let banditLeatherHits = 0; let dogLeatherHits = 0;
const N = 4000;
for (let i = 0; i < N; i += 1) {
  const b = rollLoot({ monsterId: 'field_bandit', seed: 7, rollIndex: i }).loot;
  banditGold += b.gold; banditIron += qtyOf(b, 'iron');
  if (qtyOf(b, 'leather') > 0) banditLeatherHits += 1;
  const d = rollLoot({ monsterId: 'wild_dog', seed: 7, rollIndex: i }).loot;
  if (qtyOf(d, 'leather') > 0) dogLeatherHits += 1;
}
check('도적 골드 평균≈13', banditGold / N > 12 && banditGold / N < 14);
check('도적 철 EV≈0.45', banditIron / N > 0.35 && banditIron / N < 0.55);
check('도적 가죽 확률≈0.25', banditLeatherHits / N > 0.20 && banditLeatherHits / N < 0.30);
check('들개 가죽 확률≈0.45', dogLeatherHits / N > 0.38 && dogLeatherHits / N < 0.52);

// ---------- 상태 굴림: 결정론/연속성 ----------
function runKills(seed, monsterIds) {
  let state = createLootState(seed);
  const loots = [];
  monsterIds.forEach((monsterId, i) => {
    const r = rollMonsterLoot({ monsterId, killId: `k-${i}` }, state);
    if (!r.ok || r.duplicate) throw new Error('unexpected roll failure');
    loots.push(r.loot);
    state = r.state;
  });
  return { loots, state };
}
const mix20 = Array.from({ length: 20 }, (_, i) => listMonsterIds()[i % 4]);
const runA = runKills(1234, mix20);
const runB = runKills(1234, mix20);
check('상태 굴림 결정론 동일', JSON.stringify(runA.loots) === JSON.stringify(runB.loots)
  && JSON.stringify(runA.state) === JSON.stringify(runB.state));
const runC = runKills(4321, mix20);
check('다른 seed 다른 결과', JSON.stringify(runA.loots) !== JSON.stringify(runC.loots));
check('20마리 후 블록 리셋', runA.state.windowKills === 0 && runA.state.totalKills === 20
  && runA.state.windowTotals.iron === 0 && runA.state.windowTotals.gold === 0);

// ---------- pity 최소 보장 ----------
check('혼합 20마리 pity 충족', meetsPity(totalsOf(runA.loots)));

// 최약체만 20마리 x 여러 seed: 어떤 seed 에서도 보장 깨지면 안 된다
let pityAlways = true;
let topUpSeen = false;
for (let seed = 1; seed <= 60; seed += 1) {
  for (const weakest of ['ash_slime', 'wild_dog']) {
    let state = createLootState(seed);
    const loots = [];
    for (let i = 0; i < 20; i += 1) {
      const r = rollMonsterLoot({ monsterId: weakest, killId: `w-${seed}-${i}` }, state);
      loots.push(r.loot);
      if (r.pity.topUpApplied) topUpSeen = true;
      if (i < 19 && (r.pity.completedWindow || r.pity.topUpApplied)) pityAlways = false;
      if (i === 19 && !r.pity.completedWindow) pityAlways = false;
      state = r.state;
    }
    if (!meetsPity(totalsOf(loots))) pityAlways = false;
  }
}
check('최약체 20마리x120런 pity 항상 충족', pityAlways);
check('pity 보충 실제 발생 케이스 존재', topUpSeen);

// 40마리 = 블록 2개 각각 보장
const run40 = runKills(555, Array.from({ length: 40 }, () => 'ash_slime'));
check('40마리 블록별 pity 충족', meetsPity(totalsOf(run40.loots.slice(0, 20)))
  && meetsPity(totalsOf(run40.loots.slice(20, 40))));

// legit 19마리 누적 -> 20번째 보충 공식 정확 대조
const seenOf = (n, prefix = 's') => Object.fromEntries(
  Array.from({ length: n }, (_, i) => [`${prefix}-${i}`, 'ash_slime']));
const orderOf = (n, prefix = 's') => Array.from({ length: n }, (_, i) => `${prefix}-${i}`);
{
  let state = createLootState(9);
  for (let i = 0; i < 19; i += 1) {
    state = rollMonsterLoot({ monsterId: 'ash_slime', killId: `worst-${i}` }, state).state;
  }
  const before = { ...state.windowTotals };
  const r = rollMonsterLoot({ monsterId: 'ash_slime', killId: 'worst-19' }, state);
  const baseTotals = {
    iron: before.iron + qtyOf(r.baseLoot, 'iron'),
    leather: before.leather + qtyOf(r.baseLoot, 'leather'),
    gold: before.gold + r.baseLoot.gold,
  };
  check('20번째 보충 = 최소치 부족분 정확히', r.pity.completedWindow
    && r.pity.topUp.iron === Math.max(0, 8 - baseTotals.iron)
    && r.pity.topUp.leather === Math.max(0, 4 - baseTotals.leather)
    && r.pity.topUp.gold === Math.max(0, 150 - baseTotals.gold)
    && meetsPity({
      iron: before.iron + qtyOf(r.loot, 'iron'),
      leather: before.leather + qtyOf(r.loot, 'leather'),
      gold: before.gold + r.loot.gold,
    }));
  check('보충 후 블록 리셋+lifetime 반영', r.state.windowKills === 0
    && r.state.lifetimeTotals.gold === before.gold + r.loot.gold
    && r.state.killOrder.length === 20 && r.state.killOrder[19] === 'worst-19');
}
// 이미 최소치 초과한 블록(정찰대장 19마리): 보충 0, 그래도 리셋
{
  let state = createLootState(9);
  for (let i = 0; i < 19; i += 1) {
    state = rollMonsterLoot(
      { monsterId: 'enemy_scout_captain_small', killId: `rich-${i}` }, state).state;
  }
  check('정찰대장 19마리 누적 최소치 초과', meetsPity(state.windowTotals));
  const richR = rollMonsterLoot({ monsterId: 'wild_dog', killId: 'rich-19' }, state);
  check('초과 블록 보충0+리셋', richR.pity.completedWindow && !richR.pity.topUpApplied
    && richR.loot.gold === richR.baseLoot.gold && richR.state.windowKills === 0);
}

// 블록 중간에는 보충 없음
const midR = rollMonsterLoot({ monsterId: 'ash_slime', killId: 'mid-1' }, createLootState(3));
check('블록 중간 보충 없음', !midR.pity.completedWindow && !midR.pity.topUpApplied
  && midR.state.windowKills === 1 && midR.loot.gold === midR.baseLoot.gold);

// ---------- 멱등/원본 변형 0 ----------
const st0 = createLootState(77);
const st0Snapshot = JSON.stringify(st0);
const input0 = { monsterId: 'field_bandit', killId: 'dup-1' };
const first = rollMonsterLoot(input0, st0);
check('원본 state/input 변형0', JSON.stringify(st0) === st0Snapshot
  && input0.monsterId === 'field_bandit' && Object.keys(input0).length === 2);
const dup = rollMonsterLoot({ monsterId: 'field_bandit', killId: 'dup-1' }, first.state);
check('같은 killId 멱등(재지급0)', dup.ok && dup.duplicate && dup.loot.gold === 0
  && dup.loot.materials.length === 0 && dup.state.totalKills === 1
  && dup.state.rngState === first.state.rngState);
const afterDup = rollMonsterLoot({ monsterId: 'field_bandit', killId: 'dup-2' }, dup.state);
const noDupPath = rollMonsterLoot({ monsterId: 'field_bandit', killId: 'dup-2' }, first.state);
check('멱등 호출이 RNG 흐름 안 바꿈', JSON.stringify(afterDup.loot) === JSON.stringify(noDupPath.loot));

// 반환값 deep-frozen (state/loot/pity/create/단발)
check('반환 deep-frozen', Object.isFrozen(first) && Object.isFrozen(first.state)
  && Object.isFrozen(first.state.seenKillIds) && Object.isFrozen(first.state.killOrder)
  && Object.isFrozen(first.state.windowTotals) && Object.isFrozen(first.loot)
  && Object.isFrozen(first.loot.materials) && Object.isFrozen(first.pity)
  && Object.isFrozen(st0) && Object.isFrozen(rollLoot({ monsterId: 'wild_dog', seed: 1 }))
  && Object.isFrozen(listMonsterIds()) && Object.isFrozen(expectedLoot('wild_dog')));
let freezeThrew = false;
try { first.loot.gold = 99999; } catch { freezeThrew = true; }
check('동결 루트 수정 불가+테이블 격리', freezeThrew
  && getMonsterDef('field_bandit').gold[1] === 18);

// ---------- fail-closed ----------
check('createLootState 불량 seed=null', createLootState(null) === null
  && createLootState({}) === null && createLootState(1.5) === null && createLootState('') === null);
check('createLootState 문자열 seed', createLootState('act1').seed === createLootState('act1').seed);
const badInputs = [null, undefined, 42, 'x', [], {},
  { monsterId: 'nope', killId: 'a' },
  { monsterId: 'wild_dog' },
  { monsterId: 'wild_dog', killId: '__proto__' },
  { monsterId: 'wild_dog', killId: '' },
  { monsterId: '__proto__', killId: 'a' }];
let threw = false;
let allClosed = true;
for (const bad of badInputs) {
  try {
    const r = rollMonsterLoot(bad, createLootState(1));
    if (r.ok || r.loot.gold !== 0 || r.loot.materials.length !== 0) allClosed = false;
  } catch { threw = true; }
}
check('불량 input fail-closed throw0', !threw && allClosed);
const badStates = ['junk', 42, [], { seed: -1 }, { ...createLootState(1), windowKills: 20 },
  { ...createLootState(1), windowKills: -1 },
  { ...createLootState(1), windowTotals: { iron: -1, leather: 0, gold: 0 } },
  { ...createLootState(1), rngState: 1.5 }];
let stateClosed = true;
for (const bad of badStates) {
  try {
    if (rollMonsterLoot({ monsterId: 'wild_dog', killId: 'bs-1' }, bad).ok) stateClosed = false;
  } catch { stateClosed = false; }
}
check('불량 state fail-closed throw0', stateClosed);
check('단발 불량 입력 fail-closed', !rollLoot(null).ok && !rollLoot({ monsterId: 'nope' }).ok
  && !rollLoot({ monsterId: 'wild_dog', seed: {} }).ok
  && !rollLoot({ monsterId: 'wild_dog', rollIndex: -1 }).ok);

// 던지는 getter 방어
const evil = { killId: 'e-1' };
Object.defineProperty(evil, 'monsterId', { enumerable: true, get() { throw new Error('boom'); } });
let evilResult = null;
try { evilResult = rollMonsterLoot(evil, createLootState(1)); } catch { evilResult = null; }
check('던지는 getter 방어', evilResult !== null && evilResult.ok === false);

// 프로토타입 오염 방어
const pollutedState = JSON.parse('{"version":3,"seed":1,"rngState":1,"totalKills":1,"windowKills":1,'
  + '"windowTotals":{"iron":0,"leather":0,"gold":3},'
  + '"lifetimeTotals":{"iron":0,"leather":0,"gold":3},'
  + '"seenKillIds":{"__proto__":"wild_dog"},"killOrder":["__proto__"]}');
const pr = rollMonsterLoot({ monsterId: 'wild_dog', killId: 'p-1' }, pollutedState);
check('오염 state 전체 무효+오염0+fresh대체0', !pr.ok && pr.state === null
  && pr.reason === 'invalid_state' && ({}).polluted === undefined);

// 소스 감사: 무작위 API 미사용
const src = readFileSync(new URL('../src/rpg/act1_monster_loot_table_v1.mjs', import.meta.url), 'utf8');
check('무작위 API 미사용', !src.includes('Math' + '.random') && !src.includes('Date' + '.now'));

// ---------- #740 보완: 재료 id 통일 ----------
check('재료 id iron/leather 통일(구 id 없음)',
  MONSTER_DEFS.every((d) => d.drops.every((x) => x.id !== 'iron' + '_shard'))
  && Object.keys(PITY.minimums).sort().join(',') === 'gold,iron,leather'
  && Object.keys(createLootState(1).windowTotals).sort().join(',') === 'gold,iron,leather'
  && !src.includes('iron' + '_shard'));
check('stateVersion 3 / version 2.1.0', BLOCK_META.stateVersion === 3 && BLOCK_META.version === '2.1.0' && createLootState(1).version === 3 && eqArr(createLootState(1).killOrder, []));

// ---------- #740 보완: seenKillIds/몬스터ID 불일치 ----------
const mmFirst = rollMonsterLoot({ monsterId: 'wild_dog', killId: 'mm-1' }, createLootState(31));
const mm = rollMonsterLoot({ monsterId: 'ash_slime', killId: 'mm-1' }, mmFirst.state);
check('killId 몬스터 불일치 fail-closed', !mm.ok && mm.duplicate
  && mm.reason === 'kill_monster_mismatch' && mm.monsterId === 'wild_dog'
  && mm.loot.gold === 0 && mm.loot.materials.length === 0
  && mm.state.totalKills === 1 && mm.state.rngState === mmFirst.state.rngState);
const mmDup = rollMonsterLoot({ monsterId: 'wild_dog', killId: 'mm-1' }, mm.state);
const mmNext = rollMonsterLoot({ monsterId: 'ash_slime', killId: 'mm-2' }, mm.state);
check('불일치 후 정상 duplicate/신규 처치 가능', mmDup.ok && mmDup.duplicate
  && mmNext.ok && !mmNext.duplicate && mmNext.state.totalKills === 2);

// ---------- #740 보완: 잘못된 저장 freshState 대체 금지 ----------
const noState = [null, undefined];
check('state 없음 fresh 대체 금지(state:null)', noState.every((st) => {
  const r = rollMonsterLoot({ monsterId: 'wild_dog', killId: 'ns-1' }, st);
  return !r.ok && r.state === null && r.reason === 'invalid_state' && r.loot.gold === 0;
}));
const corruptStates = [
  { ...createLootState(5), version: 1 },
  { ...createLootState(5), version: 2 },
  { ...createLootState(5), version: 4 },
  { ...createLootState(5), extraKey: 1 },
  { ...createLootState(5), totalKills: 1 },
  { ...createLootState(5), windowKills: 1 },
  { ...createLootState(5), seenKillIds: { 'x-1': 'nope' }, killOrder: ['x-1'],
    totalKills: 1, windowKills: 1,
    windowTotals: { iron: 0, leather: 0, gold: 3 }, lifetimeTotals: { iron: 0, leather: 0, gold: 3 } },
  { ...createLootState(5), seenKillIds: { 'bad key!': 'wild_dog' }, killOrder: ['bad key!'],
    totalKills: 1, windowKills: 1,
    windowTotals: { iron: 0, leather: 0, gold: 3 }, lifetimeTotals: { iron: 0, leather: 0, gold: 3 } },
  { ...createLootState(5), windowTotals: { iron: 0, leather: 0, gold: 0, bonus: 1 } },
  { ...createLootState(5), killOrder: ['ghost-1'] },
];
check('손상/구버전/불일치 저장 state:null', corruptStates.every((st) => {
  const r = rollMonsterLoot({ monsterId: 'wild_dog', killId: 'cs-1' }, st);
  return !r.ok && r.state === null && r.reason === 'invalid_state';
}));
const keepState = rollMonsterLoot({ monsterId: 'wild_dog', killId: 'keep-1' }, createLootState(5)).state;
const badInputKeep = rollMonsterLoot({ monsterId: 'nope', killId: 'keep-2' }, keepState);
check('input만 무효면 유효 state 불변 반환', !badInputKeep.ok
  && badInputKeep.reason === 'invalid_input'
  && JSON.stringify(badInputKeep.state) === JSON.stringify(keepState));

// 도달 불가능한 누적 조합 무효
const unreachable = [
  { ...createLootState(5), totalKills: 20, windowKills: 0,
    seenKillIds: seenOf(20), killOrder: orderOf(20) },
  { ...createLootState(5), totalKills: 1, windowKills: 1,
    seenKillIds: seenOf(1), killOrder: orderOf(1),
    windowTotals: { iron: 99, leather: 0, gold: 3 }, lifetimeTotals: { iron: 99, leather: 0, gold: 3 } },
  { ...createLootState(5), totalKills: 1, windowKills: 1,
    seenKillIds: seenOf(1), killOrder: orderOf(1),
    windowTotals: { iron: 0, leather: 0, gold: 1 }, lifetimeTotals: { iron: 0, leather: 0, gold: 1 } },
];
check('도달 불가능 누적 state:null', unreachable.every((st) => {
  const r = rollMonsterLoot({ monsterId: 'wild_dog', killId: 'ur-1' }, st);
  return !r.ok && r.state === null;
}));

// ---------- #740 보완: descriptor snapshot getter 0 ----------
let getterCalls = 0;
const countingGetter = (value) => ({
  enumerable: true,
  get() { getterCalls += 1; return value; },
});
const getterInput = { killId: 'g-1' };
Object.defineProperty(getterInput, 'monsterId', countingGetter('wild_dog'));
const getterState = { ...createLootState(5) };
Object.defineProperty(getterState, 'seed', countingGetter(5));
const getterTotals = {
  ...createLootState(5),
  windowTotals: { iron: 0, leather: 0 },
};
Object.defineProperty(getterTotals.windowTotals, 'gold', countingGetter(0));
const getterSeen = {
  ...createLootState(5), totalKills: 1, windowKills: 1,
  windowTotals: { iron: 0, leather: 0, gold: 3 },
  lifetimeTotals: { iron: 0, leather: 0, gold: 3 },
  seenKillIds: {},
  killOrder: ['g-0'],
};
Object.defineProperty(getterSeen.seenKillIds, 'g-0', countingGetter('wild_dog'));
const getterRoll = { seed: 1 };
Object.defineProperty(getterRoll, 'monsterId', countingGetter('wild_dog'));
const getterResults = [
  rollMonsterLoot(getterInput, createLootState(5)),
  rollMonsterLoot({ monsterId: 'wild_dog', killId: 'g-2' }, getterState),
  rollMonsterLoot({ monsterId: 'wild_dog', killId: 'g-3' }, getterTotals),
  rollMonsterLoot({ monsterId: 'wild_dog', killId: 'g-4' }, getterSeen),
  rollLoot(getterRoll),
];
check('descriptor snapshot getter 호출 0', getterCalls === 0
  && getterResults.every((r) => !r.ok)
  && getterResults[1].state === null && getterResults[2].state === null
  && getterResults[3].state === null);
const nonEnumState = { ...createLootState(5) };
Object.defineProperty(nonEnumState, 'seed', { enumerable: false, value: 5 });
const symbolState = { ...createLootState(5), [Symbol('x')]: 1 };
check('비열거/심볼 키 state 무효',
  rollMonsterLoot({ monsterId: 'wild_dog', killId: 'ne-1' }, nonEnumState).state === null
  && rollMonsterLoot({ monsterId: 'wild_dog', killId: 'ne-2' }, symbolState).state === null);

// ---------- #740 보완: rngState/누적 골드 변조 대조(replay) ----------
check('상한 명세 노출', BLOCK_META.caps.maxTotal === 1000000000
  && BLOCK_META.caps.maxSeenKills === 50000);
const MAX_TOTAL = BLOCK_META.caps.maxTotal;
const MAX_SEEN = BLOCK_META.caps.maxSeenKills;
{
  // legit 25마리(블록 1개 완료 + 5마리) 상태 기준 변조 전부 거부
  let legit = createLootState(2024);
  const seq = Array.from({ length: 25 }, (_, i) => listMonsterIds()[i % 4]);
  seq.forEach((monsterId, i) => {
    legit = rollMonsterLoot({ monsterId, killId: `battle:${i + 1}` }, legit).state;
  });
  check('legit 상태 재생 대조 통과+duplicate', rollMonsterLoot(
    { monsterId: seq[0], killId: 'battle:1' }, legit).duplicate === true);
  const cloneState = () => JSON.parse(JSON.stringify(legit));
  const tampered = [
    ['rngState +1', (c) => { c.rngState = (c.rngState + 1) >>> 0; }],
    ['rngState seed로 리셋', (c) => { c.rngState = c.seed; }],
    ['seed +1', (c) => { c.seed += 1; }],
    ['누적 골드 +1', (c) => { c.lifetimeTotals.gold += 1; }],
    ['누적 골드 -1', (c) => { c.lifetimeTotals.gold -= 1; }],
    ['누적 골드 상한 근처로 위조', (c) => { c.lifetimeTotals.gold = MAX_TOTAL - 1; }],
    ['누적 철 +1', (c) => { c.lifetimeTotals.iron += 1; }],
    ['누적 가죽 +1', (c) => { c.lifetimeTotals.leather += 1; }],
    ['window 골드 +1', (c) => { c.windowTotals.gold += 1; }],
    ['window 철 +1', (c) => { c.windowTotals.iron += 1; }],
    ['windowKills 변조', (c) => { c.windowKills += 1; }],
    ['killOrder 순서 교체', (c) => { [c.killOrder[0], c.killOrder[2]] = [c.killOrder[2], c.killOrder[0]]; }],
    ['killOrder 중복', (c) => { c.killOrder[1] = c.killOrder[0]; }],
    ['killOrder 누락', (c) => { c.killOrder.pop(); }],
    ['seen 몬스터 교체', (c) => { c.seenKillIds[c.killOrder[0]] = 'enemy_scout_captain_small'; }],
    ['totalKills 변조', (c) => { c.totalKills += 1; }],
  ];
  for (const [label, mutate] of tampered) {
    const copy = cloneState();
    mutate(copy);
    const r = rollMonsterLoot({ monsterId: 'wild_dog', killId: 'tamper-next' }, copy);
    check(`변조 거부 ${label}`, !r.ok && r.state === null && r.reason === 'invalid_state'
      && r.loot.gold === 0);
    const dupTry = rollMonsterLoot({ monsterId: seq[0], killId: 'battle:1' }, copy);
    check(`변조 상태 duplicate 조회도 거부 ${label}`, !dupTry.ok && dupTry.state === null);
  }
  // JSON 라운드트립 후에도 재생 대조 통과
  const restored = cloneState();
  check('JSON 라운드트립 상태 유효', rollMonsterLoot(
    { monsterId: 'wild_dog', killId: 'battle:26' }, restored).ok);
}
// 공통 eventKey 규격 (#741 eventId 와 동일)
check('eventKey 규격 상수', EVENT_KEY_MAX_LENGTH === 80
  && isValidEventKey('battle:1') && isValidEventKey('a'.repeat(80))
  && !isValidEventKey('a'.repeat(81)) && !isValidEventKey('-battle')
  && !isValidEventKey('_battle') && !isValidEventKey('bad key')
  && !isValidEventKey('') && !isValidEventKey('__proto__') && !isValidEventKey(42));
check('killId battle:1 / 80자 수락', rollMonsterLoot(
  { monsterId: 'wild_dog', killId: 'battle:1' }, createLootState(1)).ok
  && rollMonsterLoot({ monsterId: 'wild_dog', killId: 'k'.repeat(80) },
    createLootState(1)).ok);
check('killId 81자/선행기호 거부', !rollMonsterLoot(
  { monsterId: 'wild_dog', killId: 'k'.repeat(81) }, createLootState(1)).ok
  && !rollMonsterLoot({ monsterId: 'wild_dog', killId: '-k1' }, createLootState(1)).ok);

// seenKillIds 경계: 재생 대조를 통과하는 legit 49999 상태 구성
// (QA 쪽에서 mulberry32+테이블을 독립 재생해 기대 누적을 계산한다)
function replayExpected(seed, monsterIds) {
  let rng = seed >>> 0;
  const next = () => {
    const t = (rng + 0x6d2b79f5) >>> 0;
    rng = t;
    let r = t;
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const windowTotals = { iron: 0, leather: 0, gold: 0 };
  const lifetimeTotals = { iron: 0, leather: 0, gold: 0 };
  let windowKills = 0;
  for (const monsterId of monsterIds) {
    const def = MONSTER_DEFS.find((d) => d.id === monsterId);
    let gold = def.gold[0] + Math.floor(next() * (def.gold[1] - def.gold[0] + 1));
    const mats = { iron: 0, leather: 0 };
    for (const drop of def.drops) {
      const chance = next();
      const qty = drop.qty[0] + Math.floor(next() * (drop.qty[1] - drop.qty[0] + 1));
      if (chance < drop.chance && (drop.id === 'iron' || drop.id === 'leather')) {
        mats[drop.id] += qty;
      }
    }
    windowTotals.iron += mats.iron;
    windowTotals.leather += mats.leather;
    windowTotals.gold += gold;
    windowKills += 1;
    if (windowKills >= 20) {
      mats.iron += Math.max(0, 8 - windowTotals.iron);
      mats.leather += Math.max(0, 4 - windowTotals.leather);
      gold += Math.max(0, 150 - windowTotals.gold);
      windowTotals.iron = 0; windowTotals.leather = 0; windowTotals.gold = 0;
      windowKills = 0;
    }
    lifetimeTotals.iron += mats.iron;
    lifetimeTotals.leather += mats.leather;
    lifetimeTotals.gold += gold;
  }
  return { rngState: rng, windowKills, windowTotals, lifetimeTotals };
}
const almostIds = Array.from({ length: MAX_SEEN - 1 }, () => 'ash_slime');
const almostExpected = replayExpected(9, almostIds);
const almostFull = {
  ...createLootState(9), totalKills: MAX_SEEN - 1,
  windowKills: almostExpected.windowKills,
  rngState: almostExpected.rngState,
  seenKillIds: seenOf(MAX_SEEN - 1),
  killOrder: orderOf(MAX_SEEN - 1),
  windowTotals: almostExpected.windowTotals,
  lifetimeTotals: almostExpected.lifetimeTotals,
};
const fillLast = rollMonsterLoot({ monsterId: 'ash_slime', killId: 'cap-last' }, almostFull);
check('seen 49999->50000 커밋 가능(재생 대조 통과)', fillLast.ok
  && fillLast.state.totalKills === MAX_SEEN
  && Object.keys(fillLast.state.seenKillIds).length === MAX_SEEN
  && fillLast.state.killOrder.length === MAX_SEEN);
const fullNew = rollMonsterLoot({ monsterId: 'ash_slime', killId: 'cap-new' }, fillLast.state);
const fullDup = rollMonsterLoot({ monsterId: 'ash_slime', killId: 's-0' }, fillLast.state);
check('seen 50000 신규 cap 차단/duplicate 조회 가능', !fullNew.ok
  && fullNew.reason === 'cap_exceeded' && fullNew.state.totalKills === MAX_SEEN
  && fullDup.ok && fullDup.duplicate);
const overSeen = {
  ...fillLast.state, totalKills: MAX_SEEN + 1, windowKills: (MAX_SEEN + 1) % 20,
  seenKillIds: seenOf(MAX_SEEN + 1), killOrder: orderOf(MAX_SEEN + 1),
};
check('seen 50001 저장 무효',
  rollMonsterLoot({ monsterId: 'ash_slime', killId: 'cap-over' }, overSeen).state === null);

// seed/rollIndex MAX 경계
check('seed uint32 경계', createLootState(0) !== null
  && createLootState(4294967295) !== null
  && createLootState(4294967296) === null
  && createLootState(-1) === null
  && createLootState('x'.repeat(128)) !== null
  && createLootState('x'.repeat(129)) === null);
check('rollIndex MAX 경계', rollLoot({ monsterId: 'wild_dog', seed: 1, rollIndex: MAX_TOTAL }).ok
  && !rollLoot({ monsterId: 'wild_dog', seed: 1, rollIndex: MAX_TOTAL + 1 }).ok
  && rollLoot({ monsterId: 'wild_dog', seed: 4294967295, rollIndex: 0 }).ok
  && !rollLoot({ monsterId: 'wild_dog', seed: 4294967296, rollIndex: 0 }).ok);
check('totals MAX+1 저장 무효', rollMonsterLoot(
  { monsterId: 'wild_dog', killId: 'cap-tot' },
  { ...createLootState(9), lifetimeTotals: { iron: 0, leather: 0, gold: MAX_TOTAL + 1 } },
).state === null);

console.log(`act1_monster_loot_table_v1 QA: ${pass}/${pass + fail} checks passed`);
process.exit(fail === 0 ? 0 : 1);
