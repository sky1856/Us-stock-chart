
import assert from 'node:assert/strict';
import {SHORTCUT_GATES,validateCatalog,getGate,planUnlockGate,planGateTravel} from '../src/rpg/d1_shortcut_gates_v49.js';
let n=0;const t=(name,fn)=>{fn();n++;};
t('catalog',()=>assert.equal(validateCatalog().ok,true));
t('three gates',()=>assert.equal(SHORTCUT_GATES.length,3));
t('get',()=>assert.equal(getGate('abyss_gate').depth,3));
t('unlock dungeon side',()=>{const r=planUnlockGate({gateId:'catacombs_gate',side:'dungeon',unlockedGateIds:[],receipts:[]});assert.equal(r.ok,true);assert.equal(r.receipt,'gate_unlock:catacombs_gate');});
t('unlock town side blocked',()=>assert.equal(planUnlockGate({gateId:'catacombs_gate',side:'town',unlockedGateIds:[],receipts:[]}).ok,false));
t('duplicate unlock',()=>{const r=planUnlockGate({gateId:'catacombs_gate',side:'town',unlockedGateIds:['catacombs_gate'],receipts:['gate_unlock:catacombs_gate']});assert.equal(r.duplicate,true);});
t('travel town to dungeon',()=>assert.equal(planGateTravel({gateId:'blood_corridor_gate',from:'arden_town',to:'blood_corridor',unlockedGateIds:['blood_corridor_gate']}).ok,true));
t('travel reverse',()=>assert.equal(planGateTravel({gateId:'blood_corridor_gate',from:'blood_corridor',to:'arden_town',unlockedGateIds:['blood_corridor_gate']}).ok,true));
t('locked travel',()=>assert.equal(planGateTravel({gateId:'abyss_gate',from:'arden_town',to:'abyss_entrance',unlockedGateIds:[]}).reason,'gate-locked'));
t('wrong route',()=>assert.equal(planGateTravel({gateId:'abyss_gate',from:'catacombs',to:'abyss_entrance',unlockedGateIds:['abyss_gate']}).ok,false));
t('foreign receipt ignored',()=>assert.equal(planUnlockGate({gateId:'abyss_gate',side:'dungeon',unlockedGateIds:[],receipts:['act1_ending:blood_lord']}).ok,true));
t('forged own receipt',()=>assert.equal(planUnlockGate({gateId:'abyss_gate',side:'dungeon',unlockedGateIds:[],receipts:['gate_unlock:!!']}).ok,false));
t('getter',()=>{let c=0;const o={};Object.defineProperty(o,'gateId',{enumerable:true,get(){c++;throw 0;}});assert.equal(planUnlockGate(o).ok,false);assert.equal(c,0);});
t('tampered catalog',()=>assert.equal(validateCatalog([{id:'x'}]).ok,false));
console.log(`PASS ${n}`);
