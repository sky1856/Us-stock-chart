// Real stream adapter/core, controlled async loaders; no GPU or live GLB.
// Stale registration handles must never act on a replacement using the same key.
import assert from 'node:assert/strict';
import {createAstraResourceStreamAdapter} from '../src/dungeon/darkchoco_astra_csm_stream_adapter_v49.js';
import * as S from '../src/dungeon/astra_stream_coordination_v1.mjs';
import * as R from '../src/dungeon/astra_runtime_recovery_core_v1.mjs';
import * as P from '../src/dungeon/astra_profiling_core_v1.mjs';
let pass=0,fail=0;
const check=async(name,fn)=>{try{await fn();pass++;}catch(e){fail++;console.error('FAIL',name,e.message);}};
const eq=(a,b)=>assert.equal(a,b);
const flush=async()=>{for(let i=0;i<32;i++)await Promise.resolve();};
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const make=()=>createAstraResourceStreamAdapter(S,R,P,{clock:()=>0,concurrency:1});
for(let i=0;i<20;i++){
 await check('stale unregister '+i,async()=>{
  const ad=make();try{
   const old=ad.register('key',{kind:'glb',loader:()=>({old:true})});
   eq(old.unregister(),true);
   const current=ad.register('key',{kind:'glb',loader:()=>({new:true})});
   eq(old.unregister(),false);eq(ad.stats().resources,1);eq((await current.request()).new,true);
  }finally{ad.dispose();}
 });
 await check('stale request '+i,async()=>{
  const ad=make();try{
   const old=ad.register('key',{kind:'glb',loader:()=>({old:true})});old.unregister();
   let loads=0;const current=ad.register('key',{kind:'glb',loader:()=>{loads++;return {new:true};}});
   let accepted=true;try{await old.request();}catch{accepted=false;}
   eq(accepted,false);eq(loads,0);eq((await current.request()).new,true);eq(loads,1);
  }finally{ad.dispose();}
 });
 await check('stale cancel '+i,async()=>{
  const ad=make(),d=deferred();try{
   const old=ad.register('key',{kind:'glb',loader:()=>({old:true})});old.unregister();
   const current=ad.register('key',{kind:'glb',loader:()=>d.promise});
   const pending=current.request().then(v=>({ok:true,v}),()=>({ok:false}));
   await flush();const cancelled=old.cancel();d.resolve({new:true});const r=await pending;await flush();
   eq(cancelled,false);eq(r.ok,true);eq(r.v.new,true);eq(ad.stats().inflight,0);
  }finally{d.resolve({});await flush();ad.dispose();}
 });
 await check('late cancellation owner '+i,async()=>{
  const ad=make(),d=deferred(),disposed=[];try{
   const old=ad.register('key',{kind:'glb',loader:()=>d.promise,disposer:v=>disposed.push('old:'+v.id)});
   const pending=old.request().then(()=>true,()=>false);await flush();
   eq(old.unregister(),true);eq(await pending,false);
   const current=ad.register('key',{kind:'glb',loader:()=>({id:'new'}),disposer:v=>disposed.push('new:'+v.id)});
   d.resolve({id:'old'});await flush();
   eq(disposed.join(),'old:old');eq((await current.request()).id,'new');eq(disposed.join(),'old:old');
  }finally{d.resolve({id:'old'});await flush();ad.dispose();}
 });
}
console.log('ASTRA stream owner QA '+pass+' PASS / '+fail+' FAIL');
if(fail)throw Error('Stale registration regression unresolved');
