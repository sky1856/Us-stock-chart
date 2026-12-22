import assert from 'node:assert/strict';
import {arbitrateVisualCaps} from '../src/dungeon/astra_control_cap_arbiter_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};const deep=(a,b)=>{assert.deepEqual(a,b);checks++};const throws=f=>{assert.throws(f);checks++};
const controllers=[{id:'gpu',required:true},{id:'thermal',required:true},{id:'memory',required:false}];
const l=(id,cap,opts={})=>({id,cap,epoch:2,startFrame:5,endFrame:10,...opts});
const p=(leases,opts={})=>arbitrateVisualCaps({epoch:2,frame:7,requested:90,controllers,leases,...opts});
let r=p([l('gpu',80),l('thermal',60),l('memory',70)]);eq(r.cap,60);eq(r.fallback,false);
r=p([l('gpu',100),l('thermal',100)]);eq(r.cap,90);deep(r.ignored,['memory']);
r=p([l('gpu',80)]);eq(r.cap,0);eq(r.fallback,true);deep(r.missing,['thermal']);
for(const x of [l('thermal',80,{epoch:1}),l('thermal',80,{startFrame:8}),l('thermal',80,{endFrame:6})]){r=p([l('gpu',80),x]);eq(r.fallback,true);eq(r.cap,0);}
for(const x of [l('bad',20),l('gpu',20),l('memory',101),null]){r=p([l('gpu',80),l('thermal',60),x]);eq(r.fallback,true);eq(r.cap,0);}
for(const opts of [{epoch:-1},{frame:1.5},{requested:101},{controllers:[controllers[0],controllers[0]]},{controllers:[{id:'?',required:true}]},{leases:null}])throws(()=>p([],opts));
for(let seed=0;seed<100;seed++){
 const cs=Array.from({length:20},(_,i)=>({id:'c'+i,required:i%3===0}));
 const ls=cs.map((c,i)=>l(c.id,(seed+i*13)%101));
 for(let requested=0;requested<=100;requested+=10){
  const opts={controllers:cs,requested};const r=p(ls,opts);
  eq(r.cap,Math.min(requested,...ls.map(x=>x.cap)));eq(r.fallback,false);
  deep(p([...ls].reverse(),{...opts,controllers:[...cs].reverse()}),r);
  const removed=ls.filter(x=>x.id!=='c0');eq(p(removed,opts).fallback,true);eq(p(removed,opts).cap,0);
 }
}
for(const id of ['gpu','thermal','memory']){
 const ls=[l('gpu',80),l('thermal',60),l('memory',70),l(id,20,{epoch:1})];
 const a=p(ls),b=p([...ls].reverse());
 deep(a,b);eq(a.cap,0);eq(a.fallback,true);deep(a.applied,[]);
}
console.log('ASTRA control cap checks: '+checks);
