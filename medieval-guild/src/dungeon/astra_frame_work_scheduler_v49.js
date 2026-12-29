// ASTRA Frame Work Scheduler v1.0.3. Cooperative optional synchronous work.
// Host injects monotonic clock and remaining frame budget. No hard deadline
// guarantee: a synchronous callback cannot be preempted.
export const MODULE_ID='astra_frame_work_scheduler_v49';
export const MODULE_VERSION='1.0.3';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const num=(x,k,min,max)=>{if(!Number.isFinite(x)||x<min||x>max)throw new RangeError(k);return x;};
const int=(x,k,min,max)=>{num(x,k,min,max);if(!Number.isInteger(x))throw new RangeError(k);return x;};
const terminal=s=>['done','failed','cancelled','blocked'].includes(s);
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
function describeError(e){
 try{return String(e?.message??e).slice(0,240)||'scheduler error';}
 catch{return 'unprintable scheduler error';}
}
export function createFrameWorkScheduler({now,maxJobs=512,maxSlices=32,maxSliceMs=2,agingFrames=8,maxDependencyEdges=65536}={}){
 if(typeof now!=='function')throw new TypeError('monotonic clock required');
 int(maxJobs,'maxJobs',1,16384);int(maxSlices,'maxSlices',1,4096);num(maxSliceMs,'maxSliceMs',.001,1000);int(agingFrames,'agingFrames',1,100000);int(maxDependencyEdges,'maxDependencyEdges',0,1048576);
 const jobs=new Map();let frame=0,seq=0,busy=false,closed=false,lastClock=-Infinity,edges=0;
 const guard=()=>{if(busy)throw Error('reentrant scheduler mutation');};
 function clock(){const t=now();if(!Number.isFinite(t)||t<lastClock)throw Error('invalid monotonic clock');lastClock=t;return t;}
 // Each dependency edge is indexed once. Only terminal transitions notify children.
 // Iterative traversal avoids stack overflow on deep failure chains.
 function settle(root){
  const queue=[root];
  for(let i=0;i<queue.length;i++){
   const parent=queue[i];
   for(const child of parent.children){
    if(terminal(child.state))continue;
    if(parent.state!=='done'){
     child.state='blocked';child.error='dependency did not complete';child.run=null;queue.push(child);
    }else if(--child.pending===0)child.readySince=frame;
   }
  }
 }
 // Read each own data field once; never call caller-supplied array methods.
 // Descriptor traps are outside the trusted-input contract, but mutation is
 // guarded during normalization. Edge cap bounds retained reverse-index memory.
 function submit(spec){
  guard();if(closed)return {ok:false,reason:'closed'};
  busy=true;
  try{
   if(!spec||typeof spec!=='object'||Array.isArray(spec))throw TypeError('invalid job');
   const read=(o,k,fallback)=>{const d=Object.getOwnPropertyDescriptor(o,k);if(!d)return fallback;if(!Object.hasOwn(d,'value'))throw TypeError('accessor');return d.value;};
   const id=read(spec,'id'),run=read(spec,'run');
   if(typeof id!=='string'||!id.trim()||typeof run!=='function')throw TypeError('invalid job');
   if(jobs.has(id))return {ok:false,reason:'duplicate'};
   if(jobs.size>=maxJobs)return {ok:false,reason:'capacity'};
   const priority=int(read(spec,'priority')??0,'priority',-100,100),estimate=num(read(spec,'estimateMs')??maxSliceMs,'estimateMs',.001,maxSliceMs),input=read(spec,'deps')??[];
   if(!Array.isArray(input))throw TypeError('invalid dependencies');
   const n=read(input,'length');
   if(!Number.isSafeInteger(n)||n<0||n>maxJobs)throw TypeError('invalid dependencies');
   const deps=[],parents=[],seen=new Set();let missing=false;
   for(let i=0;i<n;i++){
    const key=read(input,String(i));
    if(typeof key!=='string'||seen.has(key))throw TypeError('invalid dependencies');
    seen.add(key);deps.push(key);
    const p=jobs.get(key);if(!p)missing=true;else parents.push(p);
   }
   if(missing)return {ok:false,reason:'missing-dependency'};
   if(n>maxDependencyEdges-edges)return {ok:false,reason:'dependency-capacity'};
   const blocked=parents.some(p=>terminal(p.state)&&p.state!=='done'),pending=parents.filter(p=>p.state!=='done').length;
   const r={id,run:blocked?null:run,deps,children:new Set(),pending,priority,estimate,state:blocked?'blocked':'queued',order:++seq,readySince:!blocked&&pending===0?frame:null,slices:0,totalMs:0,lastMs:0,error:blocked?'dependency did not complete':null};
   jobs.set(id,r);for(const p of parents)p.children.add(r);edges+=n;
   return {ok:true};
  }finally{busy=false;}
 }
 function cancel(id){guard();const r=jobs.get(id);if(!r||terminal(r.state))return false;r.state='cancelled';r.run=null;settle(r);return true;}
 function runFrame({budgetMs,maxSlices:limit=maxSlices}={}){
  guard();num(budgetMs,'budgetMs',0,1000);int(limit,'maxSlices',0,maxSlices);
  if(closed)return Object.freeze({frame,ran:0,elapsedMs:0,overrunMs:0,maxSliceOverruns:0,clockError:null,closed:true});
  busy=true;let start=null,end=null,ran=0,overruns=0,clockError=null;
  try{
   start=clock();end=start;frame++;
   // Snapshot readiness: newly unblocked jobs run no earlier than next frame.
   // At most one slice/job/frame; aging promotes eligible waiting jobs.
   const candidates=[...jobs.values()].filter(r=>!terminal(r.state)&&r.readySince!==null);
   const score=r=>r.priority+Math.floor((frame-r.readySince)/agingFrames);
   candidates.sort((a,b)=>score(b)-score(a)||a.readySince-b.readySince||a.order-b.order);
   for(const r of candidates){
    if(ran>=limit)break;
    end=clock();const remaining=budgetMs-(end-start);
    if(remaining<.001)break;if(r.estimate>remaining)continue;
    const before=end;let done=false,next=null,err=null;
    try{
     const result=r.run(Object.freeze({frame,budgetMs:Math.min(remaining,maxSliceMs),estimateMs:r.estimate,slice:r.slices+1}));
     if(isAsyncResult(result))throw Error('async slices unsupported');
     if(!result||typeof result.done!=='boolean')throw Error('slice must return {done:boolean}');
     done=result.done;if(result.nextEstimateMs!==undefined)next=num(result.nextEstimateMs,'nextEstimateMs',.001,maxSliceMs);
    }catch(e){err=describeError(e);}
    ran++;r.slices++;
    try{end=clock();r.lastMs=end-before;r.totalMs+=r.lastMs;if(r.lastMs>maxSliceMs)overruns++;}
    catch(e){clockError=describeError(e);r.state='failed';r.error='clock failed after slice; effects may have occurred';r.run=null;settle(r);break;}
    if(err!==null){r.state='failed';r.error=err;r.run=null;}
    else if(done){r.state='done';r.run=null;}
    else{r.estimate=next??Math.min(maxSliceMs,Math.max(.001,r.lastMs));r.readySince=frame;}
    if(terminal(r.state))settle(r);
   }
   if(!clockError)end=clock();
  }catch(e){clockError=describeError(e);}
  finally{busy=false;}
  const elapsed=start===null||end===null?null:end-start;
  return Object.freeze({frame,ran,elapsedMs:clockError?null:elapsed,overrunMs:clockError?null:Math.max(0,elapsed-budgetMs),maxSliceOverruns:overruns,clockError,closed:false});
 }
 // Readiness excludes dependency waits. Slice cost is checked by runFrame.
 function isReady(id){const r=jobs.get(id);return !!r&&!terminal(r.state)&&r.readySince!==null;}
 // A reused ID receives a new generation. A terminal job still owns its ID until forgotten.
 function jobGeneration(id){return jobs.get(id)?.order??null;}
 function inspect(){return Object.freeze({frame,closed,capacity:maxJobs,jobs:Object.freeze([...jobs.values()].map(r=>Object.freeze({id:r.id,state:r.state,deps:Object.freeze(r.deps.slice()),priority:r.priority,estimateMs:r.estimate,slices:r.slices,totalMs:r.totalMs,lastMs:r.lastMs,error:r.error}))) });}
 // Terminal entries remain as dependency evidence. Remove only terminal leaves.
 // ID reuse allowed only after forgetting; host must not reuse stale job IDs.
 function forget(id){guard();const r=jobs.get(id);if(!r||!terminal(r.state)||r.children.size)return false;for(const p of r.deps)jobs.get(p).children.delete(r);edges-=r.deps.length;return jobs.delete(id);}
 function close(){guard();closed=true;for(const r of jobs.values())if(!terminal(r.state)){r.state='cancelled';r.run=null;}return inspect();}
 return Object.freeze({submit,cancel,runFrame,isReady,jobGeneration,inspect,forget,close});
}
