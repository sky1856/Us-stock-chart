// Cross-state guard matrix for actual FSM. No combat or real-device claim.
import assert from 'node:assert/strict';
import {can} from '../src/fsm.js';
import {createRun,createDungeonState,normalizeDungeon} from '../src/dungeon/schema.js';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
const ctx={B:{},C:{}};
const clone=x=>JSON.parse(JSON.stringify(x));
const bit=(n,i)=>!!(n&(1<<i));
for(const floor of [1,2,3])for(let n=0;n<32;n++){
 const run=createRun({id:'boss-'+floor+'-'+n});Object.assign(run,{floor,floorCleared:bit(n,0),bossDefeated:bit(n,1),victory:bit(n,2),defeated:bit(n,3),killedIds:['known'],pendingDrops:[{id:'d1'}]});
 const dg=createDungeonState();dg.activeRun=run;if(bit(n,4))dg.settledVictoryRunIds=[run.id];
 for(const restored of [false,true]){
  const state={phase:'DUNGEON',rpg:{dungeon:restored?normalizeDungeon(clone(dg)):dg}};
  const before=JSON.stringify(state);
  const test=(type,expected,extra={})=>eq(can(state,{type,...extra},ctx).ok,expected);
  test('DUNGEON_DESCEND',floor<3&&run.floorCleared&&!run.victory&&!run.defeated);
  // Victory gate currently documents boss/settlement evidence. Conflicting
  // defeated+boss flags are not asserted as valid terminal game states.
  if(!run.defeated)test('DUNGEON_VICTORY',run.bossDefeated&&!run.victory&&!bit(n,4));
  test('DUNGEON_NEXT_RUN',run.victory);
  test('DUNGEON_DEFEAT',!run.victory&&!run.defeated);
  test('DUNGEON_PICKUP',!run.victory&&!run.defeated,{dropId:'d1'});
  test('DUNGEON_PICKUP',false,{dropId:'absent'});
  test('DUNGEON_KILL',false,{enemyType:'skeleton_warrior',killId:'known'});
  test('DUNGEON_KILL',!run.victory&&!run.defeated,{enemyType:'skeleton_warrior',killId:'new'});
  eq(JSON.stringify(state),before);
 }
}
for(const type of ['DUNGEON_DESCEND','DUNGEON_VICTORY','DUNGEON_NEXT_RUN','DUNGEON_DEFEAT']){
 eq(can({phase:'DUNGEON',rpg:{dungeon:createDungeonState()}},{type},ctx).ok,false);
}
console.log('ASTRA floor/boss guard QA '+checks+' PASS');
