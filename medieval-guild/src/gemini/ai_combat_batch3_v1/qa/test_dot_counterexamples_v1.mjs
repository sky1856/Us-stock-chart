import assert from 'node:assert/strict';
import { createSubDungeonBossState, stepSubDungeonBoss } from '../modules/ai_sub_dungeon_boss_v1.js';
import { createFieldBossState, stepFieldBoss } from '../modules/ai_field_boss_4pack_v1.js';
import { planCompanionActions } from '../modules/ai_companion_3hero_v1.js';
import { computeCavalryFormationSlots } from '../modules/ai_mounted_cavalry_v1.js';
import { createCourtyardSkirmishState, stepCourtyardSkirmish } from '../modules/ai_courtyard_skirmish_v1.js';
let n=0; const ok=(c)=>{assert.ok(c);n++;};
// 1 NaN hp / getter state
let s={...createSubDungeonBossState('hidden_vein').state,hp:NaN};
ok(stepSubDungeonBoss(s,{dt:0.1,engage:true}).ok===false);
let g={...createSubDungeonBossState('hidden_vein').state}; Object.defineProperty(g,'hp',{get(){throw new Error('x')}});
ok(stepSubDungeonBoss(g,{dt:0.1}).ok===false);
let fs={...createFieldBossState('ash_fang').state,hp:NaN};
ok(stepFieldBoss(fs,{dt:0.1}).ok===false);
// field Recover+signatureReady -> basic telegraph then basic execute
let f=createFieldBossState('ash_fang').state;
f=stepFieldBoss(f,{dt:0.1,distanceToTarget:5}).state; // Chase
f=stepFieldBoss(f,{dt:0.1,distanceToTarget:4}).state; // Telegraph sig
f=stepFieldBoss(f,{dt:1,distanceToTarget:4}).state; // Attack sig
ok(f.fsm==='Attack');
f=stepFieldBoss(f,{dt:0.4,distanceToTarget:4}).state; // Recover
f={...f,signatureReady:true};
let r=stepFieldBoss(f,{dt:2,distanceToTarget:4}); ok(r.events.includes('TELEGRAPH_BASIC'));
r=stepFieldBoss(r.state,{dt:2,distanceToTarget:4}); ok(r.events.includes('EXECUTE_BASIC'));
// 2 dup UID / self target / unproven
ok(planCompanionActions({heroRole:'warrior',companions:[{id:'dup',role:'mage',hp:10,maxHp:10},{id:'dup',role:'rogue',hp:10,maxHp:10}]}).ok===false);
ok(planCompanionActions({heroRole:'warrior',focusTargetId:'c1',focusTargetAlive:true,companions:[{id:'c1',role:'mage',hp:10,maxHp:10}]}).ok===false);
ok(planCompanionActions({heroRole:'warrior',focusTargetId:'boss',companions:[{id:'c1',role:'mage',hp:10,maxHp:10}]}).ok===false);
// 3 wedge symmetry 1..20
for(let c=1;c<=20;c++){const w=computeCavalryFormationSlots({formation:'wedge',count:c,spacing:2.5});ok(w.ok);
  const ranks={}; for(const sl of w.slots){(ranks[sl.offsetZ]=ranks[sl.offsetZ]||[]).push(sl.offsetX);}
  for(const xs of Object.values(ranks)) ok(Math.abs(xs.reduce((a,b)=>a+b,0))<1e-9);}
// 4 courtyard count-only cannot clear; replay receipts; stable slots
let cs=createCourtyardSkirmishState(7).state;
ok(stepCourtyardSkirmish(cs,{enemiesDefeatedThisTick:10}).ok===false);
let a=stepCourtyardSkirmish(cs,{anchorX:0,anchorZ:0}); let b=stepCourtyardSkirmish(a.state,{anchorX:0,anchorZ:0});
ok(JSON.stringify(a.state.encircleAssignments)===JSON.stringify(b.state.encircleAssignments));
let ids=['a','b','c','d','e','f']; let w2=stepCourtyardSkirmish(cs,{defeatReceiptIds:ids}); ok(w2.state.waveIndex===1);
let replay=stepCourtyardSkirmish(w2.state,{defeatReceiptIds:ids}); ok(replay.state.remainingEnemies===8);
console.log(`DOT_COUNTEREXAMPLES_QA_TOTAL: ${n}/${n} PASS`);
