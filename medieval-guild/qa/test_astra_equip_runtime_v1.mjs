// Equipment runtime regression: six slots, replacement, JSON round trip,
// equipped salvage rejection, and unknown legacy item guard.
// RED on known bad baseline: do not merge before production fix.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createInitialState } from '../src/state.js';
import { can, reduce } from '../src/fsm.js';
import * as Dungeon from '../src/dungeon/rules.js';
const ctx={B:JSON.parse(readFileSync(new URL('../data/balance.json',import.meta.url),'utf8'))._,
 C:JSON.parse(readFileSync(new URL('../data/content.json',import.meta.url),'utf8'))};
const clone=x=>JSON.parse(JSON.stringify(x));
const slots=['weapon','helmet','armor','gloves','ring','boots'];
let passed=0,failed=0;
function check(name,fn){try{fn();passed++;}catch(e){failed++;console.error('FAIL',name,e.message);}}
function fixture(seed,phase){
 const s=createInitialState(seed,ctx);
 s.phase=phase; // explicit synthetic state, not a claimed live transition
 const dg=s.rpg.dungeon;
 dg.inventory=[];dg.equipped=Object.fromEntries(slots.map(x=>[x,null]));
 for(const slot of slots){
  const a=Dungeon.DUNGEON_GEAR.find(x=>x.slot===slot&&x.grade==='common');
  const b=Dungeon.DUNGEON_GEAR.find(x=>x.slot===slot&&x.grade==='rare');
  assert.ok(a&&b,slot+' catalog pair');
  dg.inventory.push({uid:slot+'-a',itemId:a.id,lv:1},{uid:slot+'-b',itemId:b.id,lv:2});
 }
 return s;
}
function move(s,intent){const before=clone(s),r=reduce(s,intent,ctx);assert.deepEqual(s,before);assert.equal(r.ok,true,r.reason);return r.state;}
function reject(s,intent){const before=clone(s);assert.equal(can(s,intent,ctx).ok,false);const r=reduce(s,intent,ctx);assert.equal(r.ok,false);assert.deepEqual(s,before);assert.deepEqual(r.state,before);}
function inventory(s){return s.rpg.dungeon.inventory.map(x=>[x.uid,x.itemId,x.lv]);}
for(const phase of ['HUB','DUNGEON'])for(let seed=1;seed<=20;seed++){
 let s=fixture(seed,phase);const items=inventory(s),model=Object.fromEntries(slots.map(x=>[x,null]));
 for(const slot of slots){
  check(phase+' '+seed+' '+slot+' lifecycle',()=>{
   s=move(s,{type:'DUNGEON_EQUIP',uid:slot+'-a'});model[slot]=slot+'-a';
   assert.deepEqual(s.rpg.dungeon.equipped,model);assert.deepEqual(inventory(s),items);
   reject(s,{type:'DUNGEON_SALVAGE',uid:slot+'-a'});
   s=move(s,{type:'DUNGEON_EQUIP',uid:slot+'-b'});model[slot]=slot+'-b';
   assert.deepEqual(s.rpg.dungeon.equipped,model);assert.deepEqual(inventory(s),items);
   assert.equal(Dungeon.equippedItemFor(s.rpg.dungeon,slot).uid,slot+'-b');
   s=clone(s);s=move(s,{type:'DUNGEON_UNEQUIP',slot});model[slot]=null;
   assert.deepEqual(s.rpg.dungeon.equipped,model);assert.deepEqual(inventory(s),items);
   reject(s,{type:'DUNGEON_UNEQUIP',slot});
  });
 }
 check(phase+' '+seed+' invalid requests',()=>{
  reject(s,{type:'DUNGEON_EQUIP',uid:'missing-uid'});
  reject(s,{type:'DUNGEON_UNEQUIP',slot:'invalid-slot'});
 });
}
// Known counterexample: old/unknown catalog id must fail without throwing or
// mutating the original state. Preserve inventory for explicit migration.
for(const phase of ['HUB','DUNGEON']){
 const s=fixture(777,phase);s.rpg.dungeon.inventory.push({uid:'unknown-1',itemId:'removed-catalog-id'});
 check(phase+' unknown saved gear rejection',()=>reject(clone(s),{type:'DUNGEON_EQUIP',uid:'unknown-1'}));
 check(phase+' unknown saved gear salvage rejection',()=>reject(clone(s),{type:'DUNGEON_SALVAGE',uid:'unknown-1'}));
 check(phase+' unknown already equipped can be safely unequipped',()=>{
  const saved=clone(s);saved.rpg.dungeon.equipped.weapon='unknown-1';
  const items=inventory(saved),next=move(saved,{type:'DUNGEON_UNEQUIP',slot:'weapon'});
  assert.equal(next.rpg.dungeon.equipped.weapon,null);assert.deepEqual(inventory(next),items);
 });
}
console.log('ASTRA equipment runtime QA: '+passed+' PASS / '+failed+' FAIL');
if(failed)throw Error('Equipment regression unresolved: '+failed+' failing cases');
