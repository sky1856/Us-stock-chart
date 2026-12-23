import assert from 'node:assert/strict';
import {createGpuContextRecovery} from '../src/dungeon/astra_gpu_context_recovery_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
const g=createGpuContextRecovery(),other=createGpuContextRecovery();
const initial=g.resourceToken();eq(Object.isFrozen(initial),true);eq(g.canUseResource(initial),true);
eq(g.canUseResource(other.resourceToken()),false);eq(g.canUseResource({...initial}),false);
g.lost(0);eq(g.resourceToken(),null);eq(g.canUseResource(initial),false);
const a=g.begin().token;eq(g.canUseResource(a),false);eq(g.complete(a,false).state,'lost');
const b=g.begin().token;eq(a.generation,b.generation);eq(g.resourceToken(),null);
eq(g.complete(a,true).ok,false);eq(g.complete(b,true).state,'ready');eq(g.resourceToken(),b);
eq(g.canRender(a.generation),true);eq(g.canUseResource(a),false);eq(g.canUseResource(b),true);
eq(g.canUseResource({...b}),false);eq(g.canUseResource(null),false);
eq(g.lost(0).ok,false);eq(g.canUseResource(b),true);
g.lost(b.generation);eq(g.canUseResource(b),false);
const c=g.begin().token;g.lost(c.generation);eq(g.complete(c,true).ok,false);
const d=g.begin().token;eq(g.complete(d,'true').ok,false);eq(g.canUseResource(d),false);
eq(g.complete(d,true).ok,true);eq(g.canUseResource(d),true);eq(g.canUseResource(c),false);
g.close();eq(g.resourceToken(),null);eq(g.canUseResource(d),false);
const exhausted=createGpuContextRecovery({maxAttempts:1});exhausted.lost(0);
const e=exhausted.begin().token;exhausted.complete(e,false);eq(exhausted.resourceToken(),null);eq(exhausted.canUseResource(e),false);
for(let seed=0;seed<100;seed++){
 const x=createGpuContextRecovery({maxAttempts:3});let current=x.resourceToken();const old=[];
 for(let i=0;i<20;i++){
  old.push(current);x.lost(current.generation);eq(x.resourceToken(),null);
  const n=1+(seed+i)%3;
  for(let j=0;j<n;j++){
   const t=x.begin().token;eq(x.canUseResource(t),false);
   if(j+1<n){old.push(t);x.complete(t,false);}
   else{x.complete(t,true);current=t;}
  }
  eq(x.canUseResource(current),true);
  eq(old.every(t=>!x.canUseResource(t)),true);
  eq(x.canUseResource({...current}),false);
 }
 x.close();eq(x.canUseResource(current),false);
}
console.log('ASTRA GPU attempt resource gate QA '+checks+' PASS');
