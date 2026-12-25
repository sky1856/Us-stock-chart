
import assert from 'node:assert/strict';
import {planDoorwayAi,CHOKEPOINT_CONFIG} from '../src/rpg/dungeon_doorway_chokepoint_v49.js';
let n=0;const t=(name,fn)=>{fn();n++;};
const enemies=[{id:'e3',distanceM:5,hasLineOfSight:true,hpPct:100},{id:'e1',distanceM:1,hasLineOfSight:true,hpPct:100},{id:'e2',distanceM:2,hasLineOfSight:true,hpPct:100},{id:'e4',distanceM:20,hasLineOfSight:false,hpPct:100}];
t('max two attackers',()=>{const r=planDoorwayAi({doorwayWidthM:1.2,enemies});assert.equal(r.attackerCount,2);assert.equal(r.queuedCount,1);});
t('closest first',()=>assert.equal(planDoorwayAi({doorwayWidthM:1.2,enemies}).assignments[0].enemyId,'e1'));
t('no los far idle',()=>assert.equal(planDoorwayAi({doorwayWidthM:1.2,enemies}).assignments.at(-1).action,'idle'));
t('near no los aggro by radius',()=>assert.equal(planDoorwayAi({doorwayWidthM:1.2,enemies:[{id:'e1',distanceM:6,hasLineOfSight:false,hpPct:50}]}).assignments[0].aggro,true));
t('dead idle',()=>assert.equal(planDoorwayAi({doorwayWidthM:1.2,enemies:[{id:'e1',distanceM:1,hasLineOfSight:true,hpPct:0}]}).assignments[0].action,'idle'));
t('duplicate enemy rejected',()=>assert.equal(planDoorwayAi({doorwayWidthM:1.2,enemies:[enemies[0],enemies[0]]}).ok,false));
t('huge distance rejected',()=>assert.equal(planDoorwayAi({doorwayWidthM:1.2,enemies:[{id:'e1',distanceM:1e250,hasLineOfSight:true,hpPct:1}]}).ok,false));
t('sparse rejected',()=>assert.equal(planDoorwayAi({doorwayWidthM:1.2,enemies:new Array(2)}).ok,false));
t('getter not run',()=>{let c=0;const o={};Object.defineProperty(o,'enemies',{enumerable:true,get(){c++;throw 0;}});assert.equal(planDoorwayAi(o).ok,false);assert.equal(c,0);});
t('config',()=>assert.equal(CHOKEPOINT_CONFIG.maxAttackers,2));
console.log(`PASS ${n}`);
