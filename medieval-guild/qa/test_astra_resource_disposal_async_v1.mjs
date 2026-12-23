import {createResourceCore} from '../src/dungeon/astra_resource_core_v49.js';
let checks=0;const check=(ok)=>{if(!ok)throw Error('check '+(checks+1));checks++;};
const tick=()=>new Promise(r=>setImmediate(r));
async function exercise(dispose){
 const r=createResourceCore({gpuBudget:100,cpuBudget:100});let cleaned=0;
 for(const [id,fn] of [['bad',dispose],['good',()=>cleaned++]]){
  const a=r.admit({id,resource:{},gpuBytes:10,cpuBytes:1,dispose:fn});check(a.ok);a.lease.release();
 }
 const out=r.close();check(!out.complete&&cleaned===1);check(out.gpuBytes===10&&out.cpuBytes===1);
 check(out.failures===1&&out.evictions===1);check(out.entries[0].error==='async disposer unsupported');
 await tick();
}
let loops=0;const self={then(resolve){loops++;resolve(loops<1000?self:0);}};
await exercise(()=>self);check(loops===0);
let called=0;await exercise(()=>({async then(){called++;throw Error('not called');}}));check(called===0);
let reads=0;await exercise(()=>({get then(){reads++;throw Error('getter');}}));check(reads===0);
await exercise(()=>Promise.reject(Error('native')));
let overridden=0;const p=Promise.reject(Error('native override'));p.then=()=>{overridden++;throw Error('override');};
await exercise(()=>p);check(overridden===0);
let species=0;class Custom extends Promise{static get [Symbol.species](){species++;return Promise;}}
const sub=Custom.resolve(1);await exercise(()=>sub);check(species===0);
let late=0;const payload={};const fulfilled=Promise.resolve(payload);payload.then=()=>{late++;};
await exercise(()=>fulfilled);check(late===0);
console.log('ASTRA async disposal guard QA '+checks+' PASS');
