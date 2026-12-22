import assert from 'node:assert/strict';
import {createGpuContextRecovery} from '../src/dungeon/astra_gpu_context_recovery_v1.mjs';
let checks=0;
const eq=(a,b)=>{assert.equal(a,b);checks++};
const throws=f=>{assert.throws(f);checks++};
for(const n of [0,-1,33,1.5,NaN,Infinity])throws(()=>createGpuContextRecovery({maxAttempts:n}));
const g=createGpuContextRecovery();
eq(g.canRender(0),true);eq(g.begin().ok,false);
eq(g.lost(1).ok,false);eq(g.lost(0).state,'lost');eq(g.canRender(0),false);eq(g.canRender(1),false);
eq(g.lost(1).reason,'already-lost');eq(g.snapshot().generation,1);
const a=g.begin();eq(a.state,'restoring');eq(g.begin().ok,false);eq(g.canRender(1),false);
eq(g.complete({...a.token},true).ok,false);eq(g.complete(a.token,'true').ok,false);
eq(g.lost(0).ok,false);eq(g.lost(1).generation,2);eq(g.complete(a.token,true).ok,false);
const b=g.begin();eq(b.attempts,2);eq(g.complete(b.token,false).state,'lost');
const c=g.begin();eq(g.complete(c.token,true).state,'ready');eq(g.canRender(2),true);eq(g.canRender(1),false);
eq(g.complete(c.token,true).ok,false);eq(g.lost(2).attempts,0);
const d=g.begin();eq(g.close().state,'closed');eq(g.close().state,'closed');eq(g.complete(d.token,true).ok,false);eq(g.begin().ok,false);eq(g.lost(3).ok,false);eq(g.canRender(3),false);
const e=createGpuContextRecovery({maxAttempts:1});e.lost(0);const f=e.begin();eq(e.complete(f.token,false).state,'exhausted');eq(e.begin().ok,false);eq(e.lost(1).ok,false);
const h=createGpuContextRecovery({maxAttempts:1});h.lost(0);const i=h.begin();eq(h.lost(1).state,'exhausted');eq(h.complete(i.token,true).ok,false);
for(let seed=0;seed<100;seed++){
 const x=createGpuContextRecovery({maxAttempts:3});let epoch=0;
 for(let j=0;j<10;j++){
  eq(x.canRender(epoch),true);x.lost(epoch);epoch++;
  const t=x.begin();eq(x.canRender(epoch),false);
  if((seed+j)%2===0){x.lost(epoch);epoch++;eq(x.complete(t.token,true).ok,false);const u=x.begin();eq(x.complete(u.token,true).state,'ready');}
  else eq(x.complete(t.token,true).state,'ready');
  eq(x.canRender(epoch),true);eq(x.canRender(epoch-1),false);
 }
}
console.log('ASTRA GPU recovery checks: '+checks);
