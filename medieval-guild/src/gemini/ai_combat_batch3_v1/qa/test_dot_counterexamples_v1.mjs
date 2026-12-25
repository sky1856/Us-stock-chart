import assert from 'node:assert/strict';
import { createSubDungeonBossState, stepSubDungeonBoss } from '../modules/ai_sub_dungeon_boss_v1.js';
import { createFieldBossState, stepFieldBoss, FIELD_BOSS_ID_ALIASES, resolveFieldBossId, getFieldBossSpec } from '../modules/ai_field_boss_4pack_v1.js';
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
// 4 courtyard: no host authority -> wiring held, fake strings cannot clear
let cs=createCourtyardSkirmishState(7).state;
ok(cs.hostAuthority==='unverified'&&cs.verified===false&&cs.applied===false&&cs.wiringHeld===true);
ok(stepCourtyardSkirmish(cs,{enemiesDefeatedThisTick:10}).ok===false);
for(const c of [6,8,10]) ok(stepCourtyardSkirmish(cs,{defeatReceiptIds:Array.from({length:c},(_,i)=>`fake-${i}`)}).ok===false);
let a=stepCourtyardSkirmish(cs,{anchorX:0,anchorZ:0}); let b=stepCourtyardSkirmish(a.state,{anchorX:0,anchorZ:0});
ok(JSON.stringify(a.state.encircleAssignments)===JSON.stringify(b.state.encircleAssignments));
// verified host roster: session/wave/UID/hostConfirmed receipts only
const ROSTER=[['a','b','c','d','e','f'],['g','h','i','j','k','l','m','n'],['o','p','q','r','s','t','u','v','w','x']];
const host={sessionId:'sess-1',waves:ROSTER.map(enemyUids=>({enemyUids}))};
let hs=createCourtyardSkirmishState(7,host).state;
ok(hs.hostAuthority==='verified'&&hs.verified===true&&hs.applied===true);
let seq=0; const rc=(wave,enemyUid,extra={})=>({receiptId:`r-${++seq}`,sessionId:'sess-1',wave,enemyUid,hostConfirmed:true,...extra});
ok(stepCourtyardSkirmish(hs,{defeatReceiptIds:['a','b','c','d','e','f']}).ok===false); // strings forbidden
ok(stepCourtyardSkirmish(hs,{defeatReceiptIds:[rc(1,'a',{sessionId:'other'})]}).ok===false);
ok(stepCourtyardSkirmish(hs,{defeatReceiptIds:[rc(2,'g')]}).ok===false); // next wave
ok(stepCourtyardSkirmish(hs,{defeatReceiptIds:[rc(1,'zzz')]}).ok===false); // unregistered UID
ok(stepCourtyardSkirmish(hs,{defeatReceiptIds:[rc(1,'a',{hostConfirmed:false})]}).ok===false);
ok(stepCourtyardSkirmish(hs,{defeatReceiptIds:[...ROSTER[0].map(u=>rc(1,u)),rc(1,'a')]}).ok===false); // excess
let w2=stepCourtyardSkirmish(hs,{defeatReceiptIds:ROSTER[0].map(u=>rc(1,u)),anchorX:0,anchorZ:0});
ok(w2.ok&&w2.state.waveIndex===1&&w2.state.encircleAssignments.length===8);
ok(stepCourtyardSkirmish(w2.state,{defeatReceiptIds:[rc(1,'a')]}).ok===false); // previous wave
let replay=stepCourtyardSkirmish(w2.state,{defeatReceiptIds:[rc(2,'g',{receiptId:w2.state.processedReceiptIds[0]})]});
ok(replay.ok===false&&w2.state.remainingEnemies===8); // duplicate receipt rejected, state untouched
// fixed slots: survivors keep slot/coords after neighbour deaths
const before=new Map(w2.state.encircleAssignments.map(x=>[x.enemyUid,x]));
let afterKill=stepCourtyardSkirmish(w2.state,{defeatReceiptIds:[rc(2,'g'),rc(2,'h')],anchorX:0,anchorZ:0});
ok(afterKill.ok&&afterKill.state.encircleAssignments.length===6);
for(const x of afterKill.state.encircleAssignments){const p=before.get(x.enemyUid);
  ok(x.slotIndex===p.slotIndex&&x.targetX===p.targetX&&x.targetZ===p.targetZ&&x.role===p.role);}
// proxy descriptor traps fail closed, never throw
const trap=(t)=>new Proxy(t,{getOwnPropertyDescriptor(){throw new Error('trap')}});
let threw=false,rProxy; try{rProxy=stepCourtyardSkirmish(hs,{defeatReceiptIds:trap([rc(1,'a')])});}catch{threw=true;}
ok(!threw&&rProxy.ok===false);
try{rProxy=stepCourtyardSkirmish({...hs,processedReceiptIds:trap([])},{});}catch{threw=true;}
ok(!threw&&rProxy.ok===false);
try{rProxy=stepCourtyardSkirmish({...hs,encircleAssignments:trap([])},{});}catch{threw=true;}
ok(!threw&&rProxy.ok===false);
try{rProxy=stepCourtyardSkirmish(trap({...hs}),trap({}));}catch{threw=true;}
ok(!threw&&rProxy.ok===false);
// 5 field boss #755 alias red_pickaxe_giant -> canonical rusty_pickaxe_giant
ok(FIELD_BOSS_ID_ALIASES.red_pickaxe_giant==='rusty_pickaxe_giant');
ok(resolveFieldBossId('red_pickaxe_giant')==='rusty_pickaxe_giant');
ok(resolveFieldBossId('rusty_pickaxe_giant')==='rusty_pickaxe_giant');
ok(resolveFieldBossId('nope')===null&&resolveFieldBossId(42)===null);
ok(getFieldBossSpec('red_pickaxe_giant').bossId==='rusty_pickaxe_giant');
let aliasCreated=createFieldBossState('red_pickaxe_giant');
ok(aliasCreated.ok&&aliasCreated.state.bossId==='rusty_pickaxe_giant'&&aliasCreated.aliasApplied===true);
let aliasStep=stepFieldBoss(aliasCreated.state,{dt:0.1,distanceToTarget:5});
ok(aliasStep.ok&&aliasStep.state.bossId==='rusty_pickaxe_giant');
let aliasRestored=stepFieldBoss({...aliasCreated.state,bossId:'red_pickaxe_giant'},{dt:0.1,distanceToTarget:5});
ok(aliasRestored.ok&&aliasRestored.state.bossId==='rusty_pickaxe_giant');
console.log(`DOT_COUNTEREXAMPLES_QA_TOTAL: ${n}/${n} PASS`);
