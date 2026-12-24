
import assert from 'node:assert/strict';
import {AMBUSH_BOSS,validateAmbushCatalog,planAmbushTrigger,planAmbushReward} from '../src/rpg/d1_ambush_room_boss_v49.js';
let n=0;const t=(name,fn)=>{fn();n++;};
t('catalog',()=>assert.equal(validateAmbushCatalog().ok,true));
t('no warning cutscene',()=>assert.equal(AMBUSH_BOSS.warningCutscene,false));
t('trigger',()=>{const r=planAmbushTrigger({runId:'r1',roomId:'dark_room',triggeredRunIds:[],partyLevel:8});assert.equal(r.spawn,true);assert.equal(r.doorLocks,true);});
t('trigger duplicate',()=>assert.equal(planAmbushTrigger({runId:'r1',roomId:'dark_room',triggeredRunIds:['r1'],partyLevel:8}).spawn,false));
t('reward needs record',()=>assert.equal(planAmbushReward({runId:'r1',records:[],receipts:[],rngValue:0}).ok,false));
t('reward cleaver',()=>{const r=planAmbushReward({runId:'r1',records:['ambush_defeat:butcher:r1'],receipts:[],rngValue:0.01});assert.equal(r.itemId,'butcher_cleaver');assert.equal(r.grantsRecord,null);});
t('reward meat',()=>assert.equal(planAmbushReward({runId:'r1',records:['ambush_defeat:butcher:r1'],receipts:[],rngValue:0.99}).itemId,'rare_meat'));
t('duplicate reward zero',()=>{const r=planAmbushReward({runId:'r1',records:['ambush_defeat:butcher:r1'],receipts:['ambush_reward:r1'],rngValue:0});assert.equal(r.silver,0);});
t('foreign receipt ignored',()=>assert.equal(planAmbushReward({runId:'r1',records:['ambush_defeat:butcher:r1'],receipts:['gate_unlock:abyss_gate'],rngValue:0.5}).ok,true));
t('invalid rng',()=>assert.equal(planAmbushReward({runId:'r1',records:['ambush_defeat:butcher:r1'],receipts:[],rngValue:1}).ok,false));
t('getter',()=>{let c=0;const o={};Object.defineProperty(o,'runId',{enumerable:true,get(){c++;throw 0;}});assert.equal(planAmbushTrigger(o).ok,false);assert.equal(c,0);});
t('sparse',()=>assert.equal(planAmbushTrigger({runId:'r2',roomId:'x',triggeredRunIds:new Array(1),partyLevel:1}).ok,false));
console.log(`PASS ${n}`);
