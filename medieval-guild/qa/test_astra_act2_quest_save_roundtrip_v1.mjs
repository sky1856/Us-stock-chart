// Cross-module Act II quest + save migration contract, not live game wiring.
// Every completed quest is saved, JSON restored, then claimed again.
import assert from 'node:assert/strict';
import * as Q from '../src/rpg/act2_quest_state_gemini.js';
import * as M from '../src/rpg/act2_save_migration_gemini.js';
let checks=0;
const eq=(a,b)=>{assert.equal(a,b);checks++;};
const deep=(a,b)=>{assert.deepEqual(a,b);checks++;};
const clone=x=>JSON.parse(JSON.stringify(x));
const records=['boss_defeat:blood_lord','npc_talk:captain_sella'];
const receipt={id:'voyage_act1_to_act2_001',bridgeId:'act1_to_act2_departure',fromZoneId:'arden_castle_town',toZoneId:'act2_harbor',rewardReceiptId:'receipt_act1_to_act2_departure',boardedSeq:2,arrivedSeq:3};
for(let trial=0;trial<100;trial++){
 const level=20+trial%30,branches={h4_lighthouse_oil:trial%2?'odo_salt_barrier':'mara_flare',h7_fortress_gate:'lune_ritual'};
 let state=Q.createInitialQuestState({playerLevel:level,bridgeState:'arrived',records}).state;
 const base={schemaVersion:1,playerId:'hero_'+trial,level,silver:123,xp:45,records,bridgeState:'arrived',act:2,voyageReceipt:receipt,inventory:[{uid:'gear_'+trial,mods:[1,2]}],claimedReceiptIds:[receipt.rewardReceiptId]};
 for(const quest of Q.ACT2_QUEST_CATALOG.filter(x=>x.kind==='main')){
  const qid=quest.id;
  let res=Q.transitionQuest(state,{type:'accept',questId:qid});eq(res.ok,true);state=res.state;
  if(branches[qid]){res=Q.transitionQuest(state,{type:'choose_branch',questId:qid,branchId:branches[qid]});eq(res.ok,true);state=res.state;}
  res=Q.transitionQuest(state,{type:'complete',questId:qid});eq(res.ok,true);
  const claim=Q.claimQuestReward(res.state,qid);eq(claim.ok,true);eq(claim.granted,true);state=claim.state;
  const converted=M.migrateSaveV1ToV2({...base,questState:state});eq(converted.ok,true);eq(converted.save.act,2);
  const saved=clone(converted.save);eq(M.verifySaveChecksum(saved).valid,true);eq(M.validateSaveSchema(saved).ok,true);
  const restored=M.migrateSaveV1ToV2(saved);eq(restored.ok,true);eq(restored.migrated,false);
  deep(restored.save.questState,state);deep(restored.save.inventory,base.inventory);deep(restored.save.preserved.claimedReceiptIds,base.claimedReceiptIds);
  eq(Q.validateQuestState(restored.save.questState).ok,true);
  const repeated=Q.claimQuestReward(restored.save.questState,qid);eq(repeated.ok,true);eq(repeated.granted,false);eq(repeated.alreadyClaimed,true);
  deep(repeated.state.totals,state.totals);state=repeated.state;
  const tampered=clone(saved);tampered.questState.totals.silver+=1;eq(M.verifySaveChecksum(tampered).valid,false);eq(M.migrateSaveV1ToV2(tampered).ok,false);
 }
 const invalid=M.migrateSaveV1ToV2({...base,level:11,questState:state});eq(invalid.ok,false);
}
console.log('ASTRA Act II quest/save cross-module QA '+checks+' PASS');
