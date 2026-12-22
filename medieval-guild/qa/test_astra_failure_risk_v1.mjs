import assert from 'node:assert/strict';
import {createFailureRisk} from '../src/dungeon/astra_failure_risk_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};const near=(a,b)=>{assert.ok(Math.abs(a-b)<1e-10);checks++};const throws=f=>{assert.throws(f);checks++};
const rec=(p,i,s,epoch=0,valid=true)=>p.record({epoch,sequence:i,signal:s,valid});
for(const o of [{baseline:0},{alternative:1},{baseline:.2,alternative:.1},{threshold:0},{minSamples:0}])throws(()=>createFailureRisk(o));
const p=createFailureRisk({baseline:.1,alternative:.5,threshold:3,minSamples:3});
eq(p.snapshot().status,'warming');rec(p,0,true);rec(p,1,true);eq(p.snapshot().latched,false);rec(p,2,true);eq(p.snapshot().status,'alert');
rec(p,3,false);eq(p.snapshot().latched,true);eq(rec(p,3,true),false);
rec(p,5,false);eq(p.snapshot().latched,false);eq(p.snapshot().samples,1);
eq(rec(p,6,null,0,false),false);eq(p.snapshot().samples,0);eq(rec(p,6,true),false);
eq(rec(p,0,true,1),true);eq(rec(p,7,true,0),false);p.reset();eq(p.snapshot().epoch,null);
for(let seed=0;seed<100;seed++){
 const q=createFailureRisk({baseline:.1,alternative:.3,threshold:5,minSamples:8});
 let score=0,latched=false;
 for(let i=0;i<100;i++){
  const signal=(seed+i*17)%13<3;score=Math.max(0,Math.min(5,score+Math.log(signal?3:.7/.9)));
  if(i>=7&&score>=5)latched=true;
  eq(rec(q,i,signal),true);near(q.snapshot().score,score);eq(q.snapshot().latched,latched);
 }
}
console.log('ASTRA failure risk checks: '+checks);
