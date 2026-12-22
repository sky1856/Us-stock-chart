import assert from 'node:assert/strict';
import {planImportanceRefresh} from '../src/dungeon/astra_importance_refresh_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};const deep=(a,b)=>{assert.deepEqual(a,b);checks++};const throws=f=>{assert.throws(f);checks++};
const req=(id,cost)=>({id,cost,kind:'required'});const opt=(id,cost,importance,lastRefresh=9,maxAge=5)=>({id,cost,importance,lastRefresh,maxAge,kind:'visual-cache'});
const plan=(items,budget=10)=>planImportanceRefresh({frame:10,budget,items});
let r=plan([req(3,6),opt(2,4,10),opt(1,4,90)]);deep(r.selected.map(x=>x.id),[3,1]);deep(r.deferred,[2]);eq(r.spent,10);
r=plan([req(3,12),opt(1,4,10,0,5),opt(2,1,100)]);deep(r.selected.map(x=>x.id),[1,3]);eq(r.overBudget,6);deep(r.deferred,[2]);
r=plan([opt(5,8,100),opt(2,2,10),req(9,3)],5);deep(r.selected.map(x=>x.id),[9,2]);deep(r.deferred,[5]);
deep(plan([opt(1,1,10,8),opt(2,1,10,7)],1).selected.map(x=>x.id),[2]);
for(const items of [[req(1,0)],[req(1,1),req(1,1)],[{id:1,cost:1,kind:'ai'}],[opt(1,1,101)],[opt(1,1,2,11)],[opt(1,1,2,9,0)],Array(1)])throws(()=>plan(items));
for(let seed=0;seed<100;seed++){
 const items=Array.from({length:40},(_,i)=>i%7===0?req(i,1+i%6):opt(i,1+i%8,(i*13+seed)%101,(i+seed)%11,1+i%9));
 const r=plan(items,seed);deep(plan([...items].reverse(),seed),r);
 const all=r.selected.map(x=>x.id).concat(r.deferred);eq(new Set(all).size,40);eq(all.length,40);
 eq(r.spent,r.selected.reduce((s,x)=>s+x.cost,0));eq(r.overBudget,Math.max(0,r.spent-seed));
 for(const x of items){if(x.kind==='required'||10-x.lastRefresh>=x.maxAge)eq(r.selected.some(y=>y.id===x.id),true);}
 if(r.overBudget>0)eq(r.selected.some(x=>x.reason==='optional'),false);
}
console.log('ASTRA importance checks: '+checks);
