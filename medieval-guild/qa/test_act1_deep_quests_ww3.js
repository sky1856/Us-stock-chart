import assert from 'node:assert/strict';
import {
  ACT1_DEEP_CHAIN, DEEP_ENTRY, DEEP_ZONE_ORDER,
  validateChain, availableStages, planStageReward,
} from '../src/rpg/act1_deep_quests_ww3.js';

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const clone = () => JSON.parse(JSON.stringify(ACT1_DEEP_CHAIN));

// 정상 체인
ok(validateChain(ACT1_DEEP_CHAIN).ok, 'catalog valid');
ok(ACT1_DEEP_CHAIN.stages.length === 6, '6 stages');
ok(DEEP_ENTRY.requiresStageId === 'q7_hell_wasteland', 'entry q7');
ok(DEEP_ENTRY.doesNotReplaceBossDefeatRecord === 'boss_defeat:blood_lord', 'no replace');
for (const z of DEEP_ZONE_ORDER) ok(ACT1_DEEP_CHAIN.stages.some((s) => s.zone === z), `zone ${z}`);

// 반례: 빈/오염 입력
for (const bad of [null, undefined, 42, 'x', [], {}]) ok(!validateChain(bad).ok, 'bad chain rejected');
{ const c = clone(); c.stages = []; ok(!validateChain(c).ok, 'empty stages'); }
{ const c = clone(); c.stages[0].objectives[0].type = 'fly'; ok(!validateChain(c).ok, 'fly rejected'); }
{ const c = clone(); c.stages[0].objectives[0].type = 'constructor'; ok(!validateChain(c).ok, 'constructor rejected'); }
{ const c = clone(); c.stages[1].objectives[1].target = 'blood_lord'; ok(!validateChain(c).ok, 'blood_lord target rejected'); }
{ const c = clone(); c.stages[1].objectives[1].target = 'choco_goddess'; ok(!validateChain(c).ok, 'type/target mismatch'); }
{ const c = clone(); c.stages[0].reward.silver = 1e250; ok(!validateChain(c).ok, 'huge reward'); }
{ const c = clone(); c.stages[0].reward.xp = Number.NaN; ok(!validateChain(c).ok, 'NaN reward'); }
{ const c = clone(); c.stages[2].requires = ['d1_warden_warning']; ok(!validateChain(c).ok, 'skip requires'); }
{ const c = clone(); c.stages[2].requires = ['d3_funeral_salt']; ok(!validateChain(c).ok, 'self requires'); }
{ const c = clone(); c.stages[3].zone = 'hell_wasteland'; ok(!validateChain(c).ok, 'zone regress'); }
{ const c = clone(); c.stages[4].minLevel = 10; ok(!validateChain(c).ok, 'level regress'); }
{ const c = clone(); c.entry.requiresStageId = 'q8_warlord_finale'; ok(!validateChain(c).ok, 'entry forged'); }
{ const c = clone(); c.stages[5].objectives[0].target = 'keeper_letter'; ok(!validateChain(c).ok, 'finale relic required'); }
{ const c = clone(); c.stages[1].id = c.stages[0].id; ok(!validateChain(c).ok, 'duplicate id'); }
{ const c = clone(); delete c.stages[1]; ok(!validateChain(c).ok, 'sparse stages'); }
{ const c = clone(); Object.defineProperty(c.stages[0], 'title', { get() { throw new Error('boom'); } });
  ok(!validateChain(c).ok, 'throwing getter rejected without throw'); }
{ const c = clone(); c.stages[0].objectives[0].quantity = 2; ok(!validateChain(c).ok, 'talk quantity must 1'); }
{ const c = clone(); c.stages[0].objectives.push({ type: 'talk', target: 'hell_gate_warden', quantity: 1 });
  ok(!validateChain(c).ok, 'duplicate objective'); }

// 진행 상태
ok(availableStages({ entryStageCompleted: true, completedStageIds: [] }).available[0] === 'd1_warden_warning', 'first available');
ok(!availableStages({ entryStageCompleted: false, completedStageIds: [] }).ok, 'q7 required');
ok(!availableStages({ entryStageCompleted: true, completedStageIds: ['d3_funeral_salt'] }).ok, 'gap forged completion');
ok(!availableStages({ entryStageCompleted: true, completedStageIds: ['nope'] }).ok, 'unregistered completed');
const all = ACT1_DEEP_CHAIN.stages.map((s) => s.id);
const doneState = availableStages({ entryStageCompleted: true, completedStageIds: all });
ok(doneState.ok && doneState.chainComplete && doneState.completionRecord === DEEP_ENTRY.completionRecord, 'chain complete record');
ok(availableStages({ entryStageCompleted: true, completedStageIds: all.slice(0, 2) }).available[0] === 'd3_funeral_salt', 'next stage');

// 보상 영수증 1회
const p1 = planStageReward({ stageId: 'd4_deep_warden', claimedReceiptIds: [] });
ok(p1.ok && p1.payout.silver === 260 && p1.payout.xp === 1100, 'payout amounts');
const p2 = planStageReward({ stageId: 'd4_deep_warden', claimedReceiptIds: [p1.payout.receiptId] });
ok(p2.ok && p2.payout.silver === 0 && p2.payout.alreadyClaimed, 'duplicate claim pays 0');
ok(!planStageReward({ stageId: 'blood_lord', claimedReceiptIds: [] }).ok, 'unregistered stage');
ok(!planStageReward(null).ok, 'null request');

console.log(`WW3 QA ${pass} pass, 0 fail`);
