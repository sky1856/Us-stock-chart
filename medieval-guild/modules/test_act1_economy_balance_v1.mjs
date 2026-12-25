// QA for act1_economy_balance_v1
// run: node medieval-guild/modules/test_act1_economy_balance_v1.mjs
import { readFileSync } from 'node:fs';
import {
  MODULE_ID, VERSION, BLOCK_META, MAX_LEVEL, MAX_RELIC_STAGE,
  LEVEL_CURVE, TOTAL_EXP_TO_MAX, TOTAL_GOLD_REWARD_TO_MAX,
  CLASSES, MATERIAL_IDS, COMMON_MATERIAL, RELICS,
  expToNextLevel, cumulativeExpForLevel, goldRewardForLevel, levelForTotalExp,
  getRelic, getRelicStageCost, createEconomyState,
  grantExp, earnGold, spendGold, upgradeRelic,
  sellRelic, dismantleRelic, canSellRelic,
} from './act1_economy_balance_v1.mjs';

let checks = 0;
let failures = 0;
function check(label, condition) {
  checks += 1;
  if (!condition) {
    failures += 1;
    console.error(`FAIL: ${label}`);
  }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const BAD_AMOUNTS = [-1, -100, NaN, Infinity, -Infinity, 1.5, '10', null, undefined, {}, [], true];

// --- meta / frozen / purity surface ---
check('module id/version', MODULE_ID === 'act1_economy_balance_v1' && VERSION === '1.0.0');
check('BLOCK_META frozen + flags', Object.isFrozen(BLOCK_META)
  && BLOCK_META.maxLevel === 50 && BLOCK_META.relicFailRate === 0
  && BLOCK_META.relicSellable === false && BLOCK_META.relicDismantlable === false);
check('catalogs frozen deep', Object.isFrozen(LEVEL_CURVE) && Object.isFrozen(LEVEL_CURVE[0])
  && Object.isFrozen(RELICS) && Object.isFrozen(RELICS[0].stages[0].materials));
const src = readFileSync(new URL('./act1_economy_balance_v1.mjs', import.meta.url), 'utf8');
check('no random/clock/io in module', !/Math\.random|Date\.|performance\.|fetch\(|require\(|from 'node:/.test(src));

// --- Lv50 curve ---
check('curve length 50', LEVEL_CURVE.length === 50 && MAX_LEVEL === 50);
check('curve levels 1..50 sequential', LEVEL_CURVE.every((r, i) => r.level === i + 1));
check('expToNext positive 1..49, 0 at 50',
  LEVEL_CURVE.slice(0, 49).every((r) => Number.isSafeInteger(r.expToNext) && r.expToNext > 0)
  && LEVEL_CURVE[49].expToNext === 0);
check('expToNext strictly increasing 1..49',
  LEVEL_CURVE.slice(0, 49).every((r, i, a) => i === 0 || r.expToNext > a[i - 1].expToNext));
check('cumulative consistent', LEVEL_CURVE.every((r, i) => (i === 0
  ? r.cumulativeExp === 0
  : r.cumulativeExp === LEVEL_CURVE[i - 1].cumulativeExp + LEVEL_CURVE[i - 1].expToNext)));
check('goldReward positive increasing', LEVEL_CURVE.every((r, i, a) => r.goldReward > 0
  && (i === 0 || r.goldReward > a[i - 1].goldReward)));
check('spot values Lv1/Lv50', expToNextLevel(1).expToNext === 110
  && expToNextLevel(50).expToNext === 0
  && cumulativeExpForLevel(1).cumulativeExp === 0
  && cumulativeExpForLevel(50).cumulativeExp === TOTAL_EXP_TO_MAX
  && TOTAL_EXP_TO_MAX === 648901 && TOTAL_GOLD_REWARD_TO_MAX === 87242
  && goldRewardForLevel(50).goldReward === 3768);
for (const bad of [0, 51, -1, NaN, Infinity, 2.5, '3', null]) {
  check(`invalid level rejected ${String(bad)}`,
    !expToNextLevel(bad).ok && !cumulativeExpForLevel(bad).ok && !goldRewardForLevel(bad).ok);
}
check('levelForTotalExp boundaries',
  levelForTotalExp(0).level === 1
  && levelForTotalExp(109).level === 1
  && levelForTotalExp(110).level === 2
  && levelForTotalExp(TOTAL_EXP_TO_MAX - 1).level === 49
  && levelForTotalExp(TOTAL_EXP_TO_MAX).level === 50
  && levelForTotalExp(TOTAL_EXP_TO_MAX + 99999).level === 50
  && levelForTotalExp(TOTAL_EXP_TO_MAX + 99999).capped === true);
for (const row of LEVEL_CURVE) {
  check(`levelForTotalExp exact Lv${row.level}`,
    levelForTotalExp(row.cumulativeExp).level === row.level);
}
for (const bad of BAD_AMOUNTS) {
  check(`levelForTotalExp bad amount ${String(bad)}`, !levelForTotalExp(bad).ok);
}

// --- 4직업 유품 5단계 재료/비용/실패0% ---
check('4 classes', eq([...CLASSES], ['warrior', 'mage', 'rogue', 'ranger']) && RELICS.length === 4);
check('material ids', eq([...MATERIAL_IDS],
  ['relic_shard', 'oath_steel', 'ember_core', 'shadow_thread', 'wind_feather']));
let relicGoldTotal = 0;
for (const relic of RELICS) {
  check(`${relic.classId} relic shape`, relic.maxStage === MAX_RELIC_STAGE
    && relic.failRate === 0 && relic.successRate === 1
    && relic.sellable === false && relic.dismantlable === false
    && relic.stages.length === 5);
  let prevGold = 0;
  for (const stage of relic.stages) {
    const cost = getRelicStageCost(relic.classId, stage.stage);
    check(`${relic.classId} stage${stage.stage} cost/fail0`, cost.ok
      && cost.gold > prevGold && cost.failRate === 0 && cost.successRate === 1
      && cost.materials[COMMON_MATERIAL] > 0
      && cost.materials[relic.classMaterial] > 0
      && Object.keys(cost.materials).length === 2);
    prevGold = stage.gold;
  }
  relicGoldTotal = relic.stages.reduce((s, x) => s + x.gold, 0);
  check(`${relic.classId} total gold 19200 / shard 40 / class 19`,
    relicGoldTotal === 19200
    && relic.stages.reduce((s, x) => s + x.materials[COMMON_MATERIAL], 0) === 40
    && relic.stages.reduce((s, x) => s + x.materials[relic.classMaterial], 0) === 19);
  const copy = getRelic(relic.classId);
  let mutationThrew = false;
  try { copy.relic.stages[0].gold = 999999; } catch { mutationThrew = true; }
  check(`${relic.classId} getRelic copy isolation`, mutationThrew
    && getRelic(relic.classId).relic.stages[0].gold === 500);
  check(`${relic.classId} canSell false`, canSellRelic(relic.classId).ok
    && canSellRelic(relic.classId).sellable === false
    && canSellRelic(relic.classId).dismantlable === false);
}
for (const badStage of [0, 6, -1, NaN, Infinity, 1.5, '1', null]) {
  check(`stage cost invalid stage ${String(badStage)}`, !getRelicStageCost('warrior', badStage).ok);
}
for (const badClass of ['paladin', '', '__proto__', 'constructor', 42, null, undefined]) {
  check(`unknown class ${String(badClass)}`, !getRelic(badClass).ok
    && !getRelicStageCost(badClass, 1).ok && !canSellRelic(badClass).ok);
}

// --- state creation validation (음수/NaN/미지 키/위험 키) ---
const rich = () => createEconomyState({
  gold: 100000,
  materials: { relic_shard: 200, oath_steel: 50, ember_core: 50, shadow_thread: 50, wind_feather: 50 },
}).state;
check('create default state', (() => {
  const r = createEconomyState();
  return r.ok && r.state.gold === 0 && r.state.level === 1 && r.state.totalExp === 0
    && eq(r.state.relicStages, { warrior: 0, mage: 0, rogue: 0, ranger: 0 })
    && Object.isFrozen(r.state) && Object.isFrozen(r.state.materials);
})());
for (const bad of BAD_AMOUNTS.filter((x) => x !== undefined)) {
  check(`create gold bad ${String(bad)}`, !createEconomyState({ gold: bad }).ok);
  check(`create totalExp bad ${String(bad)}`, !createEconomyState({ totalExp: bad }).ok);
  check(`create material bad ${String(bad)}`,
    !createEconomyState({ materials: { relic_shard: bad } }).ok);
}
check('create unknown key/material/class rejected',
  !createEconomyState({ gems: 1 }).ok
  && !createEconomyState({ materials: { diamond: 1 } }).ok
  && !createEconomyState({ relicStages: { paladin: 1 } }).ok
  && !createEconomyState({ relicStages: { warrior: 6 } }).ok
  && !createEconomyState({ relicStages: { warrior: -1 } }).ok
  && !createEconomyState({ relicStages: { warrior: NaN } }).ok);
check('create dangerous/accessor rejected', (() => {
  const danger = JSON.parse('{"__proto__":{"polluted":true}}');
  const accessor = {};
  Object.defineProperty(accessor, 'gold', { enumerable: true, get() { throw new Error('boom'); } });
  return !createEconomyState(danger).ok && !createEconomyState(accessor).ok
    && ({}).polluted === undefined;
})());

// --- grantExp / earn / spend: 음수·NaN 거부, 만렙 캡, 무변경 ---
{
  const s0 = rich();
  const snapshot = JSON.stringify(s0);
  for (const bad of BAD_AMOUNTS) {
    check(`grantExp bad ${String(bad)}`, !grantExp(s0, bad).ok
      && eq(grantExp(s0, bad).state, JSON.parse(snapshot)));
    check(`earnGold bad ${String(bad)}`, !earnGold(s0, bad).ok);
    check(`spendGold bad ${String(bad)}`, !spendGold(s0, bad).ok);
  }
  check('input state unmutated after rejects', JSON.stringify(s0) === snapshot);
  const lv2 = grantExp(s0, 110);
  check('grantExp level up + gold reward', lv2.ok && lv2.state.level === 2
    && lv2.receipt.goldReward === goldRewardForLevel(2).goldReward
    && lv2.state.gold === s0.gold + lv2.receipt.goldReward);
  const maxed = grantExp(s0, TOTAL_EXP_TO_MAX + 500000);
  check('grantExp cap Lv50', maxed.ok && maxed.state.level === 50
    && maxed.state.totalExp === TOTAL_EXP_TO_MAX && maxed.receipt.capped === true
    && maxed.receipt.goldReward === TOTAL_GOLD_REWARD_TO_MAX - goldRewardForLevel(1).goldReward);
  check('spend insufficient rejected unchanged', (() => {
    const r = spendGold(s0, s0.gold + 1);
    return !r.ok && r.reason === 'insufficient_gold' && eq(r.state, JSON.parse(snapshot));
  })());
  check('earn/spend exact', earnGold(s0, 7).state.gold === s0.gold + 7
    && spendGold(s0, 7).state.gold === s0.gold - 7);
  check('invalid state rejected', !grantExp(null, 1).ok && !earnGold({ gold: -1 }, 1).ok
    && !spendGold({ ...JSON.parse(snapshot), level: 99 }, 1).ok);
}

// --- 유품 강화: 순차 1..5, 건너뛰기/중복/부족 거부 ---
{
  let state = rich();
  const startGold = state.gold;
  // 건너뛰기
  for (const skipTo of [2, 3, 5]) {
    const r = upgradeRelic(state, { classId: 'warrior', targetStage: skipTo, upgradeId: `skip-${skipTo}` });
    check(`stage skip 0->${skipTo} rejected`, !r.ok && r.reason === 'stage_skip'
      && eq(r.state, JSON.parse(JSON.stringify(state))));
  }
  // 음수/NaN 단계
  for (const bad of [-1, NaN, Infinity, 1.5, '1', null]) {
    check(`upgrade bad stage ${String(bad)}`,
      !upgradeRelic(state, { classId: 'warrior', targetStage: bad, upgradeId: 'bad-stage' }).ok);
  }
  // 순차 강화 1..5 (4직업 전부)
  for (const classId of CLASSES) {
    for (let stage = 1; stage <= 5; stage += 1) {
      const before = state;
      const r = upgradeRelic(state, { classId, targetStage: stage, upgradeId: `up-${classId}-${stage}` });
      const cost = getRelicStageCost(classId, stage);
      check(`upgrade ${classId} ->${stage}`, r.ok && r.state.relicStages[classId] === stage
        && r.receipt.failRate === 0 && r.receipt.successRate === 1
        && r.state.gold === before.gold - cost.gold
        && Object.entries(cost.materials).every(([m, q]) => r.state.materials[m] === before.materials[m] - q));
      state = r.state;
    }
    // 중복 단계 (이미 5단계에서 5/3 재시도) + 만단계 초과
    const dup = upgradeRelic(state, { classId, targetStage: 5, upgradeId: `dup-${classId}` });
    check(`duplicate stage ${classId} rejected`, !dup.ok && dup.reason === 'duplicate_stage');
    const dupLow = upgradeRelic(state, { classId, targetStage: 3, upgradeId: `dup-low-${classId}` });
    check(`duplicate lower stage ${classId} rejected`, !dupLow.ok && dupLow.reason === 'duplicate_stage');
    check(`over max stage ${classId} rejected`,
      !upgradeRelic(state, { classId, targetStage: 6, upgradeId: `over-${classId}` }).ok);
  }
  check('all relics stage5, exact total deduction',
    CLASSES.every((c) => state.relicStages[c] === 5)
    && state.gold === startGold - 19200 * 4
    && state.materials.relic_shard === 200 - 40 * 4
    && state.materials.oath_steel === 50 - 19);
  // 중복 upgradeId (다른 직업/단계로 재사용해도 거부)
  const fresh = rich();
  const first = upgradeRelic(fresh, { classId: 'mage', targetStage: 1, upgradeId: 'same-id' });
  check('first upgrade ok', first.ok);
  const dupId = upgradeRelic(first.state, { classId: 'mage', targetStage: 2, upgradeId: 'same-id' });
  check('duplicate upgradeId rejected unchanged', !dupId.ok
    && dupId.reason === 'duplicate_upgrade_id'
    && eq(dupId.state, JSON.parse(JSON.stringify(first.state))));
  const dupIdOther = upgradeRelic(first.state, { classId: 'rogue', targetStage: 1, upgradeId: 'same-id' });
  check('duplicate upgradeId other class rejected', !dupIdOther.ok
    && dupIdOther.reason === 'duplicate_upgrade_id');
  // 부족: 골드/재료
  const poor = createEconomyState({ gold: 499, materials: { relic_shard: 99, oath_steel: 99 } }).state;
  check('insufficient gold rejected', (() => {
    const r = upgradeRelic(poor, { classId: 'warrior', targetStage: 1, upgradeId: 'poor-1' });
    return !r.ok && r.reason === 'insufficient_gold' && r.state.gold === 499;
  })());
  const noMat = createEconomyState({ gold: 99999, materials: { relic_shard: 1, oath_steel: 99 } }).state;
  check('insufficient material rejected', (() => {
    const r = upgradeRelic(noMat, { classId: 'warrior', targetStage: 1, upgradeId: 'nomat-1' });
    return !r.ok && r.reason === 'insufficient_material' && r.state.gold === 99999;
  })());
  // 잘못된 요청 형태
  check('upgrade malformed requests rejected',
    !upgradeRelic(fresh, null).ok
    && !upgradeRelic(fresh, { classId: 'warrior', targetStage: 1 }).ok
    && !upgradeRelic(fresh, { classId: 'warrior', targetStage: 1, upgradeId: '' }).ok
    && !upgradeRelic(fresh, { classId: 'warrior', targetStage: 1, upgradeId: 'x', extra: 1 }).ok
    && !upgradeRelic(fresh, { classId: 'paladin', targetStage: 1, upgradeId: 'x-1' }).ok);
  // 상태 내 중복 upgradeId 목록 자체 거부
  const tampered = JSON.parse(JSON.stringify(first.state));
  tampered.appliedUpgradeIds = ['a-1', 'a-1'];
  check('state with duplicate upgradeIds rejected',
    !upgradeRelic(tampered, { classId: 'mage', targetStage: 2, upgradeId: 'a-2' }).ok);
  // 결정론: 같은 입력 = 같은 출력
  check('deterministic upgrade', eq(
    upgradeRelic(fresh, { classId: 'ranger', targetStage: 1, upgradeId: 'det-1' }),
    upgradeRelic(fresh, { classId: 'ranger', targetStage: 1, upgradeId: 'det-1' }),
  ));
}

// --- 판매/분해 불가 (전 직업, 강화 전/후) ---
{
  const s0 = rich();
  const upgraded = upgradeRelic(s0, { classId: 'warrior', targetStage: 1, upgradeId: 'sell-test-1' }).state;
  for (const classId of CLASSES) {
    for (const st of [s0, upgraded]) {
      const sell = sellRelic(st, classId);
      const dis = dismantleRelic(st, classId);
      check(`sell ${classId} rejected unchanged`, !sell.ok
        && sell.reason === 'relic_not_sellable'
        && eq(sell.state, JSON.parse(JSON.stringify(st))));
      check(`dismantle ${classId} rejected unchanged`, !dis.ok
        && dis.reason === 'relic_not_dismantlable'
        && eq(dis.state, JSON.parse(JSON.stringify(st))));
    }
  }
  check('sell/dismantle unknown class rejected',
    !sellRelic(s0, 'paladin').ok && !dismantleRelic(s0, '__proto__').ok
    && !sellRelic(null, 'warrior').ok && !dismantleRelic(null, 'warrior').ok);
}

console.log(JSON.stringify({
  module: MODULE_ID, version: VERSION, checks, failures,
  maxLevel: MAX_LEVEL, totalExpToMax: TOTAL_EXP_TO_MAX,
  totalGoldRewardToMax: TOTAL_GOLD_REWARD_TO_MAX,
  classes: [...CLASSES], relicStages: MAX_RELIC_STAGE, relicFailRate: 0,
  relicGoldTotalPerClass: relicGoldTotal, sellable: false, dismantlable: false,
}));
if (failures > 0) {
  console.error(`QA FAILED: ${failures}/${checks}`);
  process.exit(1);
}
console.log(`QA PASS: ${checks}/${checks}`);
