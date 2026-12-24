// ASTRA Resource Core v1.0.4 — explicit ownership/leases and budget accounting.
// Estimated CPU/GPU bytes, not driver telemetry. Host must release leases ONLY
// after removing all render references. Register only exclusively owned objects.
// Synchronous disposer: success means host can no longer submit this resource.
export const MODULE_ID='astra_resource_core_v49';
export const MODULE_VERSION='1.0.4';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const integer=(n,name,min=0)=>{if(!Number.isSafeInteger(n)||n<min)throw new RangeError(name);return n;};
const sum=(a,b)=>integer(a+b,'byte overflow');
// Diagnostic extraction must never interrupt cleanup or change budget accounting.
// Only observe same-realm native promises with the ordinary species path.
// No user then/accessor invocation; unsupported subclasses/cross-realm promises
// require caller-owned rejection handling. Proxies and modified intrinsics are
// outside the trusted synchronous callback contract. No async cancellation.
const nativeThen=Promise.prototype.then;
const nativeSpecies=Object.getOwnPropertyDescriptor(Promise,Symbol.species)?.get;
function isAsyncResult(value){
 if(value===null||(typeof value!=='object'&&typeof value!=='function'))return false;
 const proto=Object.getPrototypeOf(value);
 if(proto===Promise.prototype){
  const ctor=Object.getOwnPropertyDescriptor(value,'constructor')??Object.getOwnPropertyDescriptor(proto,'constructor');
  const species=Object.getOwnPropertyDescriptor(Promise,Symbol.species);
  if(ctor&&ctor.value===Promise&&species?.get===nativeSpecies&&nativeSpecies){
   try{Reflect.apply(nativeThen,value,[()=>undefined,()=>undefined]);}catch{/* spoofed brand or unsupported promise */}
  }
  return true;
 }
 // Bounded descriptor walk: never assimilate or invoke arbitrary thenables.
 let p=value,thenFound=false,thenAsync=false;
 for(let i=0;p!==null&&i<32;i++,p=Object.getPrototypeOf(p)){
  if(p===Promise.prototype)return true;
  if(!thenFound){const d=Object.getOwnPropertyDescriptor(p,'then');
   if(d){thenFound=true;thenAsync=!Object.hasOwn(d,'value')||typeof d.value==='function';}}
 }
 return p!==null||thenAsync;
}
function describeDisposalError(error){
 try{return String(error?.message??error).slice(0,240);}
 catch{return 'unprintable disposal error';}
}
// Explicit storage layout supports uncompressed or block-compressed textures.
// Includes selected mip levels, array layers/cube faces; no driver padding.
export function estimateTextureBytes({width,height,levels=1,layers=1,blockWidth=1,blockHeight=1,bytesPerBlock=4}){
 for(const [k,v] of Object.entries({width,height,levels,layers,blockWidth,blockHeight,bytesPerBlock}))integer(v,k,1);
 const maxLevels=1+Math.floor(Math.log2(Math.max(width,height)));
 if(levels>maxLevels)throw new RangeError('too many mip levels');
 let total=0,w=width,h=height;
 for(let i=0;i<levels;i++){
  total=sum(total,integer(Math.ceil(w/blockWidth)*Math.ceil(h/blockHeight)*bytesPerBlock*layers,'level overflow'));
  w=Math.max(1,Math.floor(w/2));h=Math.max(1,Math.floor(h/2));
 }
 return total;
}
export function createResourceCore({gpuBudget,cpuBudget=Number.MAX_SAFE_INTEGER}){
 integer(gpuBudget,'gpuBudget');integer(cpuBudget,'cpuBudget');
 const entries=new Map(),byObject=new WeakMap(),retired=new WeakSet();
 let gpu=0,cpu=0,tick=0,closing=false,busy=false,failures=0,evictions=0;
 function guard(){if(busy)throw new Error('reentrant resource mutation');}
 function touch(r){if(tick===Number.MAX_SAFE_INTEGER){const sorted=[...entries.values()].sort((a,b)=>a.last-b.last);tick=0;for(const x of sorted)x.last=++tick;}r.last=++tick;}
 const fits=(g,c)=>g<=gpuBudget-gpu&&c<=cpuBudget-cpu;
 const idle=()=>[...entries.values()].filter(r=>r.refs===0&&!r.pinned&&r.state==='live').sort((a,b)=>a.last-b.last||(a.id<b.id?-1:a.id>b.id?1:0));
 function destroy(r){
  if(r.refs!==0)return false;
  r.state='disposing';busy=true;
  try{
   const result=r.dispose(r.resource);
   if(isAsyncResult(result))throw Error('async disposer unsupported');
   if(result===false)throw Error('disposer returned false');
  }catch(e){r.state='failed';r.error=describeDisposalError(e);failures++;return false;}
  finally{busy=false;}
  entries.delete(r.id);byObject.delete(r.resource);retired.add(r.resource);
  gpu-=r.gpu;cpu-=r.cpu;r.resource=null;r.state='disposed';r.error=null;evictions++;return true;
 }
 function lease(r){
  r.refs++;touch(r);let released=false;
  return Object.freeze({id:r.id,get resource(){if(released||r.state!=='live')throw Error('inactive lease');return r.resource;},
   release(){guard();if(released)return false;released=true;r.refs--;touch(r);return true;}});
 }
 function admit(spec){
  guard();if(closing)return {ok:false,reason:'closed'};
  // Snapshot before eviction: trusted disposal callbacks may mutate the caller's
  // descriptor. Never re-read identity, cost or disposer after admission checks.
  let id,resource,dispose,pinned,g,c;
  busy=true;
  try{
   if(!spec||typeof spec!=='object')throw new TypeError('resource spec');
   ({id,resource,dispose}=spec);pinned=spec.pinned??false;
   g=integer(spec.gpuBytes,'gpuBytes');c=integer(spec.cpuBytes,'cpuBytes');
   if(typeof id!=='string'||!id.trim()||!resource||typeof resource!=='object'||typeof dispose!=='function'||typeof pinned!=='boolean')throw new TypeError('resource spec');
  }finally{busy=false;}
  if(entries.has(id)||byObject.has(resource)||retired.has(resource))return {ok:false,reason:'duplicate-or-retired'};
  if(g>gpuBudget||c>cpuBudget)return {ok:false,reason:'oversized'};
  // Admission within both budgets needs no eviction candidate traversal.
  if(!fits(g,c)){
   const candidates=idle();
   // Preflight before destroying anything; pinned/live/failed resources cannot
   // be treated as reclaimable. Dual-budget accounting uses safe differences.
   let freeG=gpuBudget-gpu,freeC=cpuBudget-cpu;
   for(const r of candidates){if(g<=freeG&&c<=freeC)break;freeG+=r.gpu;freeC+=r.cpu;}
   if(g>freeG||c>freeC)return {ok:false,reason:'budget-held'};
   for(const r of candidates){
    if(fits(g,c))break;
    // Never evict an idle resource that contributes nothing to a current deficit.
    // Reevaluate after each successful or failed disposal, preserving LRU order
    // among resources capable of relieving at least one still-deficient budget.
    if(!((g>gpuBudget-gpu&&r.gpu>0)||(c>cpuBudget-cpu&&r.cpu>0)))continue;
    destroy(r);
   }
   if(!fits(g,c))return {ok:false,reason:'disposal-failed'};
  }
  const r={id,resource,dispose,gpu:g,cpu:c,refs:0,pinned,last:0,state:'live',error:null};
  entries.set(r.id,r);byObject.set(r.resource,r);gpu+=g;cpu+=c;
  return {ok:true,lease:lease(r)};
 }
 function acquire(id){guard();const r=entries.get(id);return !closing&&r?.state==='live'?lease(r):null;}
 function setPinned(id,pinned){guard();const r=entries.get(id);if(!r||r.state!=='live'||typeof pinned!=='boolean'||closing)return false;r.pinned=pinned;return true;}
 function evict(id){guard();const r=entries.get(id);return !!r&&r.state==='live'&&!r.pinned&&!r.refs&&destroy(r);}
 // Failed disposal remains charged and cannot be reacquired. Explicit retry
 // requires an idempotent host disposer; never silently count it as freed.
 function retryFailed(id){guard();const r=entries.get(id);return !!r&&r.state==='failed'&&destroy(r);}
 function resize(id,g,c){
  guard();integer(g,'gpuBytes');integer(c,'cpuBytes');const r=entries.get(id);
  if(!r||r.state!=='live'||closing)return false;
  if(g>gpuBudget-gpu+r.gpu||c>cpuBudget-cpu+r.cpu)return false;
  gpu=gpu-r.gpu+g;cpu=cpu-r.cpu+c;r.gpu=g;r.cpu=c;touch(r);return true;
 }
 function inspect(){return Object.freeze({gpuBytes:gpu,cpuBytes:cpu,gpuBudget,cpuBudget,closing,failures,evictions,
  entries:Object.freeze([...entries.values()].map(r=>Object.freeze({id:r.id,gpuBytes:r.gpu,cpuBytes:r.cpu,refs:r.refs,pinned:r.pinned,state:r.state,error:r.error}))) });}
 function close(){guard();closing=true;for(const r of [...entries.values()])if(!r.refs&&r.state==='live')destroy(r);return {complete:entries.size===0,...inspect()};}
 return Object.freeze({admit,acquire,setPinned,evict,retryFailed,resize,inspect,close});
}
