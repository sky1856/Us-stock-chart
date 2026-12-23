// Independent runtime save fault matrix. Never use a real browser storage.
// Node: node --experimental-detect-module qa/test_astra_save_runtime_fault_v1.mjs
import assert from 'node:assert/strict';
import * as Save from '../src/save.js';
import { SAVE_KEY } from '../src/state.js';
let checks=0;
const eq=(a,b)=>{assert.equal(a,b);checks++;};
const deep=(a,b)=>{assert.deepEqual(a,b);checks++;};
const throws=(f)=>{assert.throws(f);checks++;};
const K=SAVE_KEY,B=K+'.bak';
const phases=['HUB','MARKET','ROUTE','TRANSIT','SETTLE','COMBAT','DUNGEON','ENDING'];
const state=(seed,phase='HUB')=>({v:1,seed,phase});
const raw=(seed,phase)=>JSON.stringify(state(seed,phase));
const bad=[null,'','{broken',JSON.stringify({v:2,phase:'HUB'}),raw(99,'TITLE'),JSON.stringify({v:1,phase:'UNKNOWN'})];
function backend(primary,backup,fail=null){
 const m=new Map();if(primary!==null)m.set(K,primary);if(backup!==null)m.set(B,backup);
 const events=[];
 const hit=(op,key)=>{events.push([op,key]);if(fail&&fail[0]===op&&fail[1]===key)throw Error('injected storage fault');};
 return {getItem(key){hit('get',key);return m.get(key)??null;},
 setItem(key,value){hit('set',key);m.set(key,String(value));},
 removeItem(key){hit('remove',key);m.delete(key);},
 peek:key=>m.get(key)??null,events};
}
// All production-localStorage accesses are trapped; the isolated in-memory
// backend is installed only through the real save.js public API.
const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
let originalTouches=0;
Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){originalTouches++;throw Error('real storage access prohibited');}});
const previous=Save.getSaveBackend();
function use(b,fn){
 const prior=Save.setSaveBackend(b);
 try{fn();}finally{Save.setSaveBackend(prior);}
}
try{
 for(let trial=0;trial<80;trial++){
  const phase=phases[trial%phases.length],old=raw(trial+1,phase),backup=raw(trial+1000,'HUB'),next=state(trial+2000,'HUB');
  for(const primary of bad){
   const b=backend(primary,backup);use(b,()=>{
    eq(Save.load()?.seed,trial+1000);eq(Save.loadBackup()?.seed,trial+1000);
    eq(b.peek(K),primary);eq(b.peek(B),backup);
    eq(Save.save(next),true);eq(b.peek(K),JSON.stringify(next));eq(b.peek(B),backup);
    eq(Save.load()?.seed,next.seed);
    eq(b.events.filter(([op,key])=>op==='set'&&key===B).length,0);
   });
   const fail=backend(primary,backup,['set',K]);use(fail,()=>{
    eq(Save.save(next),false);eq(fail.peek(K),primary);eq(fail.peek(B),backup);
    eq(Save.load()?.seed,trial+1000);
   });
  }
  const normal=backend(old,backup);use(normal,()=>{
   eq(Save.load()?.seed,trial+1);eq(Save.load()?.phase,phase);eq(Save.save(next),true);
   eq(normal.peek(B),old);eq(normal.peek(K),JSON.stringify(next));
   deep(normal.events.filter(e=>e[0]==='set'),[['set',B],['set',K]]);
  });
  for(const key of [B,K]){
   const fault=backend(old,backup,['set',key]);use(fault,()=>{
    eq(Save.save(next),false);eq(fault.peek(K),old);eq(fault.peek(B),key===B?backup:old);
    eq(Save.load()?.seed,trial+1);
   });
  }
  const read=backend(old,backup,['get',K]);use(read,()=>{
   eq(Save.load()?.seed,trial+1000);eq(Save.save(next),false);
   eq(read.peek(K),old);eq(read.peek(B),backup);
  });
  const both=backend('{broken','{broken');use(both,()=>{
   eq(Save.load(),null);eq(Save.loadBackup(),null);eq(Save.hasSave(),true);
   eq(both.events.filter(e=>e[0]!=='get').length,0);
  });
  const prior=backend(old,backup),isolated=backend(null,null,['set',K]),token='fault-qa-'+trial;
  use(prior,()=>{
   eq(Save.setSaveBackend(isolated),prior);eq(Save.claimSaveBackendOwnership(isolated,token,prior),true);
   try{
    eq(Save.isSaveBackendLocked(),true);throws(()=>Save.setSaveBackend(null));throws(()=>Save.releaseSaveBackend('other'));
    eq(Save.save(next),false);eq(Save.load(),null);eq(Save.loadBackup(),null);eq(Save.hasSave(),false);
    Save.clear();eq(prior.peek(K),old);eq(prior.peek(B),backup);eq(prior.events.length,0);
   }finally{eq(Save.releaseSaveBackend(token),prior);}
   eq(Save.isSaveBackendLocked(),false);eq(Save.load()?.seed,trial+1);
  });
 }
 eq(originalTouches,0);eq(Save.getSaveBackend(),previous);
}finally{
 if(!Save.isSaveBackendLocked())Save.setSaveBackend(previous);
 if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;
}
console.log('ASTRA save runtime fault QA '+checks+' PASS; 80 deterministic matrix rounds; isolated backend only');
