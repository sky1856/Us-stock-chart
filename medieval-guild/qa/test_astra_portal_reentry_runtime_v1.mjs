// Runtime portal reentry contract. Synthetic state, not a real player session.
// Known red baseline: no-run HUB reentry consumes a portal without entering dungeon.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createInitialState} from '../src/state.js';
import {reduce} from '../src/fsm.js';
import * as Portal from '../src/rpg/town_portal_belt.js';
import * as Guild from '../src/dungeon/guild_modules.js';
import {createRun} from '../src/dungeon/schema.js';
const ctx={B:JSON.parse(readFileSync(new URL('../data/balance.json',import.meta.url),'utf8'))._,C:JSON.parse(readFileSync(new URL('../data/content.json',import.meta.url),'utf8'))};
const clone=x=>JSON.parse(JSON.stringify(x));
let pass=0,fail=0;
const check=(name,fn)=>{try{fn();pass++;}catch(e){fail++;console.error('FAIL',name,e.message);}};
function fixture(seed,phase='DUNGEON'){
 const state=createInitialState(seed,ctx);state.phase=phase;
 const guild=Guild.guildOf(state);guild.expeditionClock=10;
 const open=Portal.openTownPortal(Portal.createTownPortalBeltState(),{portalId:'p-'+seed,dungeonId:'run-'+seed,floor:1,x:2,y:3,turn:10,ttlTurns:4});
 assert.equal(open.ok,true);
 const town=Portal.enterTownPortal(open.state,{portalId:'p-'+seed,turn:10});assert.equal(town.ok,true);
 guild.portalBelt=clone(town.state);state.rpg.guild=guild;
 state.rpg.dungeon.activeRun=phase==='DUNGEON'?{...createRun({id:'run-'+seed,origin:'village'}),floor:0}:null;
 return state;
}
const reenter=(s,id)=>reduce(s,{type:'GUILD_PORTAL_REENTER',portalId:id},ctx);
for(let seed=1;seed<=40;seed++){
 check('valid return '+seed,()=>{
  const s=fixture(seed),before=clone(s),r=reenter(s,'p-'+seed);
  assert.equal(r.ok,true);assert.deepEqual(s,before);
  assert.equal(r.state.rpg.dungeon.activeRun.floor,1);
  assert.equal(r.state.rpg.guild.portalBelt.portal,null);
  assert.equal(r.state.rpg.guild.portalBelt.usedPortalIds['p-'+seed],true);
  assert.equal(reenter(clone(r.state),'p-'+seed).ok,false);
 });
 check('expired '+seed,()=>{
  const s=fixture(seed);s.rpg.guild.expeditionClock=15;
  const before=clone(s),r=reenter(s,'p-'+seed);
  assert.equal(r.ok,false);assert.deepEqual(s,before);assert.deepEqual(r.state,before);
 });
 check('wrong id '+seed,()=>{
  const s=fixture(seed),before=clone(s),r=reenter(s,'wrong');
  assert.equal(r.ok,false);assert.deepEqual(s,before);assert.deepEqual(r.state,before);
 });
}
check('HUB no active run cannot consume portal with no dungeon transition',()=>{
 const s=fixture(99,'HUB'),before=clone(s),r=reenter(s,'p-99');
 assert.deepEqual(s,before);
 if(!r.ok){assert.deepEqual(r.state,before);return;}
 assert.equal(r.state.phase,'DUNGEON','successful reentry must enter dungeon');
 assert.equal(r.state.rpg.dungeon.activeRun?.floor,1,'successful reentry requires active run');
});
console.log('ASTRA portal runtime QA '+pass+' PASS / '+fail+' FAIL');
if(fail)throw Error('Portal runtime regression unresolved');
