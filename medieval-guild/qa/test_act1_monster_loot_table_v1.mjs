// test_act1_monster_loot_table_v1.mjs — Node 단독 실행:
// node medieval-guild/qa/test_act1_monster_loot_table_v1.mjs
import { readFileSync } from 'node:fs';
import {
  BLOCK_META, MONSTER_DEFS, PITY,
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
  iron_shard: loots.reduce((s, l) => s + qtyOf(l, 'iron_shard'), 0),
  leather: loots.reduce((s, l) => s + qtyOf(l, 'leather'), 0),
  gold: loots.reduce((s, l) => s + l.gold, 0),
});
const meetsPity = (t) => t.iron_shard >= 8 && t.leather >= 4 && t.gold >= 150;

// ---------- 메타/테이블 ----------
check('BLOCK_META 동결', Object.isFrozen(BLOCK_META));
check('MONSTER_DEFS 동결(중첩 포함)', Object.isFrozen(MONSTER_DEFS)
  && MONSTER_DEFS.every((d) => Object.isFrozen(d) && Object.isFrozen(d.gold)
    && Object.isFrozen(d.drops) && d.drops.every((x) => Object.isFrozen(x) && Object.isFrozen(x.qty))));
check('PITY 동결+명세', Object.isFrozen(PITY) && PITY.windowKills === 20
  && PITY.minimums.iron_shard === 8 && PITY.minimums.leather === 4 && PITY.minimums.gold === 150);
check('몬스터 4종 id', JSON.stringify(listMonsterIds()) === JSON.stringify(
  ['wild_dog', 'ash_slime', 'field_bandit', 'enemy_scout_captain_small']));
check('몬스터 4종 이름', JSON.stringify(MONSTER_DEFS.map((d) => d.nameKo)) === JSON.stringify(
  ['들개', '잿빛 슬라임', '들판 도적', '소형 적 정찰대장']));
check('테이블 수치 유효', MONSTER_DEFS.every((d) => d.gold[0] >= 0 && d.gold[0] <= d.gold[1]
  && d.drops.every((x) => x.chance > 0 && x.chance <= 1 && x.qty[0] >= 1 && x.qty[0] <= x.qty[1])));
check('getMonsterDef', getMonsterDef('wild_dog').nameKo === '들개' && getMonsterDef('nope') === null
  && getMonsterDef('__proto__') === null && getMonsterDef(42) === null);
const evCaptain = expectedLoot('enemy_scout_captain_small');
check('expectedLoot 정찰대장', evCaptain.gold === 47.5 && evCaptain.materials.iron_shard === 2.5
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
      && (qtyOf(r.loot, 'iron_shard') < 2 || qtyOf(r.loot, 'leather') < 1 || r.loot.gold < 35)) {
      captainFloorOk = false;
    }
  }
}
check('단발 8000회 골드/수량 범위', rangeOk);
check('정찰대장 하한(철조각2/가죽1/35G)', captainFloorOk);

// 분포 sanity (결정론이라 재실행해도 동일, 밴드는 이론값 기준 여유)
let banditGold = 0; let banditIron = 0; let banditLeatherHits = 0; let dogLeatherHits = 0;
const N = 4000;
for (let i = 0; i < N; i += 1) {
  const b = rollLoot({ monsterId: 'field_bandit', seed: 7, rollIndex: i }).loot;
  banditGold += b.gold; banditIron += qtyOf(b, 'iron_shard');
  if (qtyOf(b, 'leather') > 0) banditLeatherHits += 1;
  const d = rollLoot({ monsterId: 'wild_dog', seed: 7, rollIndex: i }).loot;
  if (qtyOf(d, 'leather') > 0) dogLeatherHits += 1;
}
check('도적 골드 평균≈13', banditGold / N > 12 && banditGold / N < 14);
check('도적 철조각 EV≈0.45', banditIron / N > 0.35 && banditIron / N < 0.55);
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
  && runA.state.windowTotals.iron_shard === 0 && runA.state.windowTotals.gold === 0);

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

// 인위적 최악 상태: 19마리 누적 0 -> 20번째에 정확히 최소치까지 보충
const worst = {
  ...createLootState(9), windowKills: 19, totalKills: 19,
  windowTotals: { iron_shard: 0, leather: 0, gold: 0 },
};
const worstR = rollMonsterLoot({ monsterId: 'ash_slime', killId: 'worst-20' }, worst);
const worstTotals = {
  iron_shard: qtyOf(worstR.loot, 'iron_shard'),
  leather: qtyOf(worstR.loot, 'leather'),
  gold: worstR.loot.gold,
};
check('최악 상태 20번째 정확히 최소치 보충', worstR.pity.completedWindow
  && worstTotals.iron_shard === 8 && worstTotals.leather === 4 && worstTotals.gold === 150);
check('보충분 = 최소치 - 기본루트', worstR.pity.topUp.iron_shard === 8 - qtyOf(worstR.baseLoot, 'iron_shard')
  && worstR.pity.topUp.gold === 150 - worstR.baseLoot.gold);
check('보충 후 블록 리셋+lifetime 반영', worstR.state.windowKills === 0
  && worstR.state.lifetimeTotals.gold === 150 && worstR.state.lifetimeTotals.iron_shard === 8);

// 이미 최소치 초과한 블록: 보충 0, 그래도 리셋
const rich = {
  ...createLootState(9), windowKills: 19, totalKills: 19,
  windowTotals: { iron_shard: 20, leather: 10, gold: 400 },
};
const richR = rollMonsterLoot({ monsterId: 'wild_dog', killId: 'rich-20' }, rich);
check('초과 블록 보충0+리셋', richR.pity.completedWindow && !richR.pity.topUpApplied
  && richR.loot.gold === richR.baseLoot.gold && richR.state.windowKills === 0);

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

// 반환 루트 수정이 테이블/다음 굴림에 영향 없음
first.loot.materials.push({ id: 'iron_shard', qty: 999 });
first.loot.gold = 99999;
check('반환 루트 격리', getMonsterDef('field_bandit').gold[1] === 18
  && rollMonsterLoot({ monsterId: 'field_bandit', killId: 'dup-1' }, createLootState(77)).loot.gold !== 99999);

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
  { ...createLootState(1), windowTotals: { iron_shard: -1, leather: 0, gold: 0 } },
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
const pollutedState = JSON.parse('{"version":1,"seed":1,"rngState":1,"totalKills":0,"windowKills":0,'
  + '"windowTotals":{"iron_shard":0,"leather":0,"gold":0},'
  + '"lifetimeTotals":{"iron_shard":0,"leather":0,"gold":0},'
  + '"seenKillIds":{"__proto__":"wild_dog"}}');
const pr = rollMonsterLoot({ monsterId: 'wild_dog', killId: 'p-1' }, pollutedState);
check('오염 state 정화 후 정상+오염0', pr.ok && !pr.duplicate && ({}).polluted === undefined
  && Object.prototype.hasOwnProperty.call(pr.state.seenKillIds, '__proto__') === false);

// 소스 감사: 무작위 API 미사용
const src = readFileSync(new URL('../src/rpg/act1_monster_loot_table_v1.mjs', import.meta.url), 'utf8');
check('무작위 API 미사용', !src.includes('Math' + '.random') && !src.includes('Date' + '.now'));

console.log(`act1_monster_loot_table_v1 QA: ${pass}/${pass + fail} checks passed`);
process.exit(fail === 0 ? 0 : 1);
