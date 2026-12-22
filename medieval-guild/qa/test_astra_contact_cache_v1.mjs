import assert from 'node:assert/strict';
import {createContactCache} from '../src/dungeon/astra_contact_cache_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};const throws=f=>{assert.throws(f);checks++};
const c=(opts={})=>({a:1,b:2,genA:0,genB:0,revA:0,revB:0,feature:0,point:[0,0,0],normal:[0,1,0],dt:1/60,...opts});
for(const opts of [{capacity:0},{capacity:65537},{maxPointDrift:-1},{minNormalDot:2},{maxImpulse:Infinity}])throws(()=>createContactCache(opts));
const x=createContactCache({capacity:2,maxImpulse:20});
eq(x.get(c()),null);eq(x.put(c(),1),false);eq(x.begin(10),true);
eq(x.put(c(),5),true);eq(x.get(c()),null);eq(x.begin(10),false);eq(x.begin(9),false);
eq(x.begin(11),true);eq(x.get(c()),5);eq(x.get(c({point:[.01,0,0]})),5);
for(const opts of [{genA:1},{genB:1},{revA:1},{revB:1},{feature:1},{dt:1/30},{point:[.03,0,0]},{normal:[1,0,0]},{normal:[0,2,0]},{a:2,b:1},{point:[NaN,0,0]}])eq(x.get(c(opts)),null);
eq(x.put(c(),21),false);eq(x.put(c(),-1),false);eq(x.put(c(),Infinity),false);
const mutable=c();eq(x.put(mutable,7),true);mutable.normal[1]=0;mutable.point[0]=99;
eq(x.begin(12),true);eq(x.get(c()),7);
eq(x.put(c({feature:1}),1),true);eq(x.put(c({feature:2}),2),true);eq(x.snapshot().size,2);eq(x.get(c()),null);
eq(x.begin(13),true);eq(x.get(c({feature:1})),1);eq(x.get(c({feature:2})),2);
eq(x.begin(14),true);eq(x.snapshot().size,0);eq(x.get(c({feature:1})),null);
eq(x.put(c(),4),true);eq(x.begin(16),true);eq(x.get(c()),null);eq(x.snapshot().size,0);
eq(x.put(c(),0),true);eq(x.begin(17),true);eq(x.get(c()),0);
x.clear();eq(x.snapshot().frame,null);eq(x.snapshot().size,0);
for(let seed=0;seed<100;seed++){
 const a=createContactCache({capacity:32});
 for(let step=0;step<100;step++){
  eq(a.begin(step),true);
  for(let j=0;j<16;j++){
   const f=c({feature:j,genA:seed});
   eq(a.get(f),step?step-1+j:null);eq(a.put(f,step+j),true);
   eq(a.get(f),null);eq(a.get(c({feature:j,genA:seed+1})),null);
  }
  eq(a.snapshot().size<=32,true);
 }
}
console.log('ASTRA contact cache checks: '+checks);
