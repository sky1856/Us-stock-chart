// Regression for repeated B6_LOOT_TAKE on an already consumed drop.
// Run: node --experimental-detect-module qa/test_astra_loot_duplicate_runtime_v1.mjs
// Known red test on ae4d25a9; do not merge until the production owner fixes it.
// Synthetic game-state fixture only; no browser or real player save access.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createInitialState } from '../src/state.js';
import { reduce } from '../src/fsm.js';
import * as Guild from '../src/dungeon/guild_modules.js';

const ctx={B:JSON.parse(readFileSync(new URL('../data/balance.json',import.meta.url),'utf8'))._,
 C:JSON.parse(readFileSync(new URL('../data/content.json',import.meta.url),'utf8'))};
const clone=x=>JSON.parse(JSON.stringify(x));
const methods=['manual_pickup','auto_dismantle','pet_loot'];
let passed=0,failed=0;
function check(name,fn){
 try{fn();passed++;}
 catch(e){failed++;console.error('FAIL',name,e.message);}
}
function fixture(seed){
 const state=createInitialState(seed,ctx);
 state.phase='HUB'; // explicit fixture, not a claimed gameplay transition
 const guild=Guild.guildOf(state);
 let drop=null;
 for(let k=0;k<100&&!drop;k++){
  const r=Guild.Batch6.b6LootForKill(guild,{killId:'qa-'+k,rank:'act_boss',act:1,magicFind:0});
  assert.equal(r.ok,true);
  drop=r.drops.find(x=>x.kind==='potion')??null;
 }
 assert.ok(drop,'deterministic potion fixture');
 state.rpg.guild=guild;
 return {state,drop};
}
function count(s){return Math.max(0,Math.floor(Number(s.rpg.dungeon.potions)||0));}
function take(s,drop,method){return reduce(s,{type:'B6_LOOT_TAKE',dropId:drop.dropId,method},ctx);}
for(const firstMethod of methods)for(const duplicateMethod of methods){
 const {state,drop}=fixture(777);
 const before=count(state);
 const first=take(state,drop,firstMethod);
 check(firstMethod+' first award',()=>{
  assert.equal(first.ok,true);assert.equal(count(first.state),before+1);
  assert.equal(count(state),before);
  assert.equal(first.state.rpg.guild.b6.loot.consumedDropIds.filter(x=>x===drop.dropId).length,1);
 });
 if(!first.ok)continue;
 for(const roundTrip of [false,true]){
  const input=roundTrip?clone(first.state):first.state;
  const snapshot=clone(input);
  const second=take(input,drop,duplicateMethod);
  const next=second.ok?second.state:input;
  const name=firstMethod+' -> '+duplicateMethod+' JSON='+roundTrip;
  check(name+' ledger exactly once',()=>{
   assert.equal(next.rpg.guild.b6.loot.consumedDropIds.filter(x=>x===drop.dropId).length,1);
  });
  check(name+' duplicate never grants potion',()=>{
   assert.equal(count(next),count(snapshot),'already consumed drop must not pay twice');
  });
  check(name+' input immutable',()=>assert.deepEqual(input,snapshot));
 }
}
console.log('ASTRA duplicate loot runtime QA: '+passed+' PASS / '+failed+' FAIL');
if(failed)throw Error('Duplicate loot regression unresolved: '+failed+' failing checks');
