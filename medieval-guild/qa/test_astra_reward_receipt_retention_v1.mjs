// Pending reward ledger retention boundary: an old granted key must not
// disappear while its corresponding pending drop still exists.
// Synthetic save fixture, never real player storage. Known red baseline.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createInitialState} from '../src/state.js';
import {recoverUnclaimedBossLoot} from '../src/fsm.js';
import {lootGrantKey} from '../src/dungeon/schema.js';
const ctx={B:JSON.parse(readFileSync(new URL('../data/balance.json',import.meta.url),'utf8'))._,C:JSON.parse(readFileSync(new URL('../data/content.json',import.meta.url),'utf8'))};
let pass=0,fail=0;
const check=(name,fn)=>{try{fn();pass++;}catch(e){fail++;console.error('FAIL',name,e.message);}};
const clone=x=>JSON.parse(JSON.stringify(x));
const drop=(id,silver)=>({id,silver,stones:0,floor:3});
function fixture(n){
 const s=createInitialState(777,ctx);s.phase='HUB';s.rpg.dungeon.activeRun=null;
 s.rpg.dungeon.pendingLootReceipts=[{runId:'old',createdAtTurn:1,drops:[drop('d0',12),drop('unpaid',7)],grantedKeys:Array.from({length:n},(_,i)=>lootGrantKey('old','d'+i))}];
 return s;
}
for(const n of [1,159,160,161,200]){
 check('retention '+n,()=>{
  const s=clone(fixture(n)),before=s.silver;
  const r=recoverUnclaimedBossLoot(s,{ctx});
  assert.equal(r.ok,true);
  assert.equal(s.silver,before+7,'paid d0 must not be granted again');
  assert.equal(r.recovered,1);assert.equal(r.skipped,1);
  const after=s.silver;recoverUnclaimedBossLoot(s,{ctx});assert.equal(s.silver,after);
 });
}
for(let i=1;i<=30;i++)check('cross-run key '+i,()=>{
 const s=fixture(1);s.rpg.dungeon.pendingLootReceipts.push({runId:'other',createdAtTurn:2,drops:[drop('d0',i)],grantedKeys:[]});
 const before=s.silver;const r=recoverUnclaimedBossLoot(s,{ctx});assert.equal(r.ok,true);
 assert.ok(Math.abs(s.silver-before-(7+i))<1e-8);assert.equal(r.recovered,2);assert.equal(r.skipped,1);
});
// Split receipts for the same run: a grant key in the first receipt must
// still suppress its matching drop in a second receipt after normalization.
for(const n of [159,160,161,200,400])for(const reverse of [false,true])check('split receipt '+n+' reverse='+reverse,()=>{
 const s=fixture(1);
 const keys=Array.from({length:n},(_,i)=>lootGrantKey('old','d'+i));
 const a={runId:'old',createdAtTurn:1,drops:[drop('unpaid',7)],grantedKeys:keys};
 const b={runId:'old',createdAtTurn:2,drops:[drop('d0',12)],grantedKeys:[]};
 s.rpg.dungeon.pendingLootReceipts=reverse?[b,a]:[a,b];
 const before=s.silver;
 const r=recoverUnclaimedBossLoot(s,{ctx});
 assert.equal(r.ok,true);assert.equal(s.silver,before+7);
 assert.equal(r.recovered,1);assert.equal(r.skipped,1);
});
// Each receipt individually fits the cap; their merged key set exceeds it.
for(let n=80;n<=100;n+=5)check('merge cap '+n,()=>{
 const s=fixture(1);
 s.rpg.dungeon.pendingLootReceipts=[
  {runId:'old',createdAtTurn:1,drops:[drop('d0',12)],grantedKeys:Array.from({length:n},(_,i)=>lootGrantKey('old','d'+i))},
  {runId:'old',createdAtTurn:2,drops:[drop('unpaid',7)],grantedKeys:Array.from({length:n},(_,i)=>lootGrantKey('old','d'+(i+n)))}
 ];
 const before=s.silver,r=recoverUnclaimedBossLoot(s,{ctx});
 assert.equal(r.ok,true);assert.equal(s.silver,before+7);
 assert.equal(r.recovered,1);assert.equal(r.skipped,1);
});
console.log('ASTRA reward receipt QA '+pass+' PASS / '+fail+' FAIL');
if(fail)throw Error('Reward receipt retention regression unresolved');
