// test_act3_snow_quests_yy1.js — YY1 QA (node 실행)
import {
  ACT3_SNOW_CHAIN, ACT3_COMPLETION, MAIN_ACT3_BOSS_ID,
  validateChain, listStages, getStage, availableStages, planStageReward,
} from '../src/rpg/act3_snow_quests_yy1.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 기본 카탈로그
check('catalog valid', validateChain().ok === true);
check('8 stages', listStages().length === 8);
check('finale id', listStages()[7] === ACT3_COMPLETION.finaleStageId);
check('boss id', MAIN_ACT3_BOSS_ID === 'abyss_avatar');
check('getStage known', getStage('s1_camp_arrival')?.zone === 'snow_foothill_camp');
check('getStage unknown null', getStage('nope') === null);
check('getStage non-string null', getStage(42) === null);
check('getStage constructor null', getStage('constructor') === null);

// 체인 위조 반례
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages[0].objectives[0].type = 'fly';
  check('unregistered type fly rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages[0].objectives[0].type = 'constructor';
  check('prototype type rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages[2].objectives[1].target = 'camp_guide_halla';
  check('defeat target npc mismatch rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages[0].objectives[1].quantity = 1e250;
  check('huge quantity rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages[1].reward.silver = Number.MAX_VALUE;
  check('huge silver rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages[1].reward.xp = NaN;
  check('NaN xp rejected (snapshot/clone null)', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages[3].zone = 'snow_foothill_camp';
  check('zone regress rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages[4].minLevel = 30;
  check('level regress rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages[1].id = c.stages[0].id;
  check('duplicate stage id rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages[0].objectives.push({ type: 'defeat', target: 'abyss_avatar', quantity: 1 });
  check('boss objective before finale rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages[7].objectives[1].quantity = 2;
  check('boss quantity 2 rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.entry.requiresRecord = 'boss_defeat:blood_lord';
  check('entry record forgery rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.completion.bossId = 'blood_lord';
  check('completion boss forgery rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.extra = 1;
  check('extra key rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); delete c.stages[0].giver;
  check('missing giver rejected', !validateChain(c).ok);
}
{
  const c = clone(ACT3_SNOW_CHAIN); c.stages = [];
  check('empty stages rejected', !validateChain(c).ok);
}
{
  // sparse 배열
  const c = clone(ACT3_SNOW_CHAIN); const sparse = []; sparse[0] = c.stages[0]; sparse[2] = c.stages[2];
  c.stages = sparse;
  check('sparse stages rejected', !validateChain(c).ok);
}
{
  // 던지는 getter — 실행되지 않고 ok:false
  let called = 0;
  const evil = {};
  Object.defineProperty(evil, 'stages', { enumerable: true, get() { called++; throw new Error('boom'); } });
  const r = validateChain(evil);
  check('throwing getter rejected without call', !r.ok && called === 0);
}
check('null chain rejected', !validateChain(null).ok);
check('array chain rejected', !validateChain([]).ok);
check('number chain rejected', !validateChain(7).ok);

// availableStages
const entry = ['boss_defeat:fallen_archbishop'];
check('entry locked without record',
  availableStages({ completedStageIds: [], records: [], level: 40 }).lockedReason === 'entry-not-met');
check('entry locked low level',
  availableStages({ completedStageIds: [], records: entry, level: 29 }).lockedReason === 'entry-not-met');
check('first unlocked',
  availableStages({ completedStageIds: [], records: entry, level: 30 }).unlocked[0] === 's1_camp_arrival');
check('second unlocked after first',
  availableStages({ completedStageIds: ['s1_camp_arrival'], records: entry, level: 31 }).unlocked[0] === 's2_frost_smith');
check('level gate for next',
  availableStages({ completedStageIds: ['s1_camp_arrival'], records: entry, level: 30 }).lockedReason === 'level-too-low');
check('non-prefix completed rejected',
  !availableStages({ completedStageIds: ['s2_frost_smith'], records: entry, level: 40 }).ok);
check('skipped completed rejected',
  !availableStages({ completedStageIds: ['s1_camp_arrival', 's3_frozen_ridge'], records: entry, level: 40 }).ok);
check('unknown completed rejected',
  !availableStages({ completedStageIds: ['zzz'], records: entry, level: 40 }).ok);
{
  const all = listStages();
  const r = availableStages({ completedStageIds: all, records: entry, level: 45 });
  check('all done without boss record = recovery', r.ok && !r.complete && r.recovery === 'replay-finale');
  const r2 = availableStages({ completedStageIds: all, records: [...entry, 'boss_defeat:abyss_avatar'], level: 45 });
  check('all done with boss record = complete', r2.ok && r2.complete === true);
}
{
  let called = 0;
  const evil = { completedStageIds: [], records: entry };
  Object.defineProperty(evil, 'level', { enumerable: true, get() { called++; return 40; } });
  const r = availableStages(evil);
  check('availableStages getter not called', !r.ok && called === 0);
}
check('availableStages extra key rejected',
  !availableStages({ completedStageIds: [], records: entry, level: 40, x: 1 }).ok);

// planStageReward
{
  const r = planStageReward({ stageId: 's1_camp_arrival', claimedReceiptIds: [] });
  check('reward plan ok', r.ok && r.silver === 200 && r.xp === 600 && r.alreadyClaimed === false);
  check('reward atomic spec', Array.isArray(r.atomicSaveWith) && r.idempotencyKey === r.receiptId);
  const r2 = planStageReward({ stageId: 's1_camp_arrival', claimedReceiptIds: [r.receiptId] });
  check('duplicate receipt pays 0', r2.ok && r2.silver === 0 && r2.xp === 0 && r2.alreadyClaimed === true);
  // 닷 7891359963: 실제 처치 기록 없이 최종 보상이 기록·은화·XP를 만들면 안 된다
  const rf0 = planStageReward({ stageId: 's8_abyss_peak_finale', claimedReceiptIds: [] });
  check('finale without boss record rejected, pays 0',
    !rf0.ok && rf0.silver === 0 && rf0.xp === 0 && rf0.grantsRecord === null
    && rf0.errors.includes('boss-record-missing'));
  const rf1 = planStageReward({ stageId: 's8_abyss_peak_finale', claimedReceiptIds: [], records: ['boss_defeat:fallen_archbishop'] });
  check('finale with only act2 record rejected', !rf1.ok && rf1.silver === 0 && rf1.grantsRecord === null);
  const rf = planStageReward({ stageId: 's8_abyss_peak_finale', claimedReceiptIds: [], records: ['boss_defeat:abyss_avatar'] });
  check('finale with canonical boss record pays, grants none',
    rf.ok && rf.silver === 2500 && rf.xp === 7000 && rf.grantsRecord === null
    && rf.requiresRecord === 'boss_defeat:abyss_avatar');
  const rfDup = planStageReward({ stageId: 's8_abyss_peak_finale', claimedReceiptIds: [rf.receiptId], records: ['boss_defeat:abyss_avatar'] });
  check('finale duplicate receipt pays 0', rfDup.ok && rfDup.silver === 0 && rfDup.alreadyClaimed === true);
  check('finale records non-array rejected',
    !planStageReward({ stageId: 's8_abyss_peak_finale', claimedReceiptIds: [], records: 'boss_defeat:abyss_avatar' }).ok);
  const rn = planStageReward({ stageId: 's3_frozen_ridge', claimedReceiptIds: [] });
  check('non-finale grants no record', rn.ok && rn.grantsRecord === null);
}
check('reward unknown stage rejected', !planStageReward({ stageId: 'zzz', claimedReceiptIds: [] }).ok);
check('reward claimed non-array rejected', !planStageReward({ stageId: 's1_camp_arrival', claimedReceiptIds: 'x' }).ok);
{
  let called = 0;
  const evil = { claimedReceiptIds: [] };
  Object.defineProperty(evil, 'stageId', { enumerable: true, get() { called++; return 's1_camp_arrival'; } });
  const r = planStageReward(evil);
  check('planStageReward getter not called', !r.ok && called === 0);
}

console.log(`YY1 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
