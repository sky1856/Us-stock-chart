import assert from 'node:assert/strict';
import {createStreamCoordinator} from '../src/dungeon/astra_stream_coordination_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
for(let i=0;i<100;i++){
 let release,disposed=0;const mode=i%4;
 const c=createStreamCoordinator({concurrency:1,load:key=>key==='old'?new Promise(r=>release=r):key,dispose:async()=>{disposed++;if(mode===0)throw Error('failed');if(mode===1)return false;if(mode===2)throw {get message(){throw Error('getter')}};}});
 const old=c.request('old').catch(()=>null);await flush();eq(typeof release,'function');eq(c.cancel('old'),true);eq(await old,null);
 const next=c.request('new');release({});await flush();eq(await next,'new');eq(disposed,1);eq(c.diagnostics().disposalFailures,mode===3?0:1);eq(c.snapshot().active,0);eq(c.snapshot().pending,0);eq(Object.isFrozen(c.diagnostics()),true);c.close();eq(c.snapshot().closed,true);
}
console.log('ASTRA stream disposal QA '+checks+' PASS');
