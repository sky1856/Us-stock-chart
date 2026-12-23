import assert from 'node:assert/strict';
import {createRecovery} from '../src/dungeon/astra_runtime_recovery_core_v1.mjs';
// Run with node --unhandled-rejections=strict; rejected results must not crash.
let t=0, checks=0;
const eq=(a,b)=>{assert.equal(a,b);checks++;};
const tick=()=>new Promise(r=>setImmediate(r));
const r=createRecovery({threshold:2,cooldownMs:10,clock:()=>t});
const checkFailure=fn=>{const out=r.run(fn);eq(out.kind,'operation');eq(out.error instanceof TypeError,true);eq(r.snapshot().busy,false);};
checkFailure(()=>Promise.reject(Error('immediate')));
await tick();
eq(r.snapshot().failures,1);
let rejectLater;
checkFailure(()=>new Promise((_,reject)=>{rejectLater=reject;}));
eq(r.snapshot().open,true);
rejectLater(Error('delayed'));await tick();
eq(r.run(()=>42).kind,'open');
t=10;eq(r.run(()=>42).value,42);eq(r.snapshot().failures,0);
let reads=0,calls=0;
const obj={get then(){reads++;return function(resolve,reject){eq(this,obj);calls++;reject(Error('thenable'));};}};
checkFailure(()=>obj);await tick();eq(reads,0);eq(calls,0);
checkFailure(()=>({then(){throw Error('throwing thenable');}}));await tick();
t=20;eq(r.run(()=>({then:42})).value.then,42);
checkFailure(()=>Promise.resolve(42));await tick();
eq(r.run(()=>null).value,null);eq(r.snapshot().failures,0);
let effects=0;
checkFailure(async()=>{await tick();effects++;throw Error('async side effect');});
await tick();await tick();eq(effects,1);eq(r.snapshot().failures,1);
eq(r.run(()=>r.run(()=>1)).value.kind,'busy');
// DOT bounded self-resolution and async then return must remain inert.
let loops=0;const self={then(resolve){loops++;resolve(loops<1000?self:0);}};
const isolated=createRecovery({threshold:100,clock:()=>0});
const reject=fn=>eq(isolated.run(fn).kind,'operation');
reject(()=>self);await tick();eq(loops,0);
let asyncCalls=0;reject(()=>({async then(){asyncCalls++;throw Error('never called');}}));await tick();eq(asyncCalls,0);
let overridden=0;const ordinary=Promise.reject(Error('native'));ordinary.then=()=>{overridden++;throw Error('override');};
reject(()=>ordinary);await tick();eq(overridden,0);
let speciesReads=0;class Custom extends Promise{static get [Symbol.species](){speciesReads++;return Promise;}}
const sub=Custom.reject(Error('caller-owned')); // Observe externally, not via the core.
Object.defineProperty(sub,'constructor',{value:Promise,configurable:true});Promise.prototype.then.call(sub,()=>{},()=>{});delete sub.constructor;
reject(()=>sub);await tick();eq(speciesReads,0);
let ctorReads=0;const customCtor=Promise.resolve(1);Object.defineProperty(customCtor,'constructor',{get(){ctorReads++;throw Error('ctor');}});
reject(()=>customCtor);await tick();eq(ctorReads,0);
let lateCalls=0;const payload={};const fulfilled=Promise.resolve(payload);payload.then=()=>{lateCalls++;};
reject(()=>fulfilled);await tick();eq(lateCalls,0);
console.log(`${checks} rejection-isolation assertions passed`);
