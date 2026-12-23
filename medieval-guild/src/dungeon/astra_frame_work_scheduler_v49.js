// ASTRA Frame Work Scheduler v1.0.0. Cooperative optional synchronous work.
// Host injects monotonic clock and remaining frame budget. No hard deadline
// guarantee: a synchronous callback cannot be preempted.
export const MODULE_ID='astra_frame_work_scheduler_v49';
export const MODULE_VERSION='1.0.1';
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
export function createFrameWorkScheduler({now,maxJobs=512,maxSlices=32,maxSliceMs=2,agingFrames=8}={}){
 if(typeof now!=='function')throw new TypeError('monotonic clock required');
 int(maxJobs,'maxJobs',1,16384);int(maxSlices,'maxSlices',1,4096);num(maxSliceMs,'maxSliceMs',.001,1000);int(agingFrames,'agingFrames',1,100000);
 const jobs=new Map();let frame=0,seq=0,busy=false,closed=false,lastClock=-Infinity;
 const guard=()=>{if(busy)throw Error('reentrant scheduler mutation');};
 function clock(){const t=now();if(!Number.isFinite(t)||t<lastClock)throw Error('invalid monotonic clock');lastClock=t;return t;}
 // Dependencies must be registered first, hence insertion order is topological.
 function propagate(){
  for(const r of jobs.values()){
   if(terminal(r.state))continue;
   if(r.deps.some(id=>{const s=jobs.get(id).state;return terminal(s)&&s!=='done';})){r.state='blocked';r.error='dependency did not complete';r.run=null;continue;}
   if(r.deps.every(id=>jobs.get(id).state==='done')){if(r.readySince===null)r.readySince=frame;}else r.readySince=null;
  }
 }
 function submit(spec){
  guard();if(closed)return {ok:false,reason:'closed'};
  if(!spec||typeof spec.id!=='string'||!spec.id.trim()||typeof spec.run!=='function')throw new TypeError('invalid job');
  if(jobs.has(spec.id))return {ok:false,reason:'duplicate'};
  if(jobs.size>=maxJobs)return {ok:false,reason:'capacity'};
  const priority=int(spec.priority??0,'priority',-100,100),estimate=num(spec.estimateMs??maxSliceMs,'estimateMs',.001,maxSliceMs),deps=spec.deps??[];
  if(!Array.isArray(deps)||Array.from(deps).some(x=>typeof x!=='string')||new Set(deps).size!==deps.length)throw new TypeError('invalid dependencies');
  if(deps.some(id=>!jobs.has(id)))return {ok:false,reason:'missing-dependency'};
  jobs.set(spec.id,{id:spec.id,run:spec.run,deps:deps.slice(),priority,estimate,state:'queued',order:++seq,readySince:null,slices:0,totalMs:0,lastMs:0,error:null});
  propagate();return {ok:true};
 }
 function cancel(id){guard();const r=jobs.get(id);if(!r||terminal(r.state))return false;r.state='cancelled';r.run=null;propagate();return true;}
 function runFrame({budgetMs,maxSlices:limit=maxSlices}={}){
  guard();num(budgetMs,'budgetMs',0,1000);int(limit,'maxSlices',0,maxSlices);
  if(closed)return Object.freeze({frame,ran:0,elapsedMs:0,overrunMs:0,maxSliceOverruns:0,clockError:null,closed:true});
  busy=true;let start=null,end=null,ran=0,overruns=0,clockError=null;
  try{
   start=clock();end=start;frame++;propagate();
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
    catch(e){clockError=describeError(e);r.state='failed';r.error='clock failed after slice; effects may have occurred';r.run=null;propagate();break;}
    if(err!==null){r.state='failed';r.error=err;r.run=null;}
    else if(done){r.state='done';r.run=null;}
    else{r.estimate=next??Math.min(maxSliceMs,Math.max(.001,r.lastMs));r.readySince=frame;}
    propagate();
   }
   if(!clockError)end=clock();
  }catch(e){clockError=describeError(e);}
  finally{busy=false;}
  const elapsed=start===null||end===null?null:end-start;
  return Object.freeze({frame,ran,elapsedMs:clockError?null:elapsed,overrunMs:clockError?null:Math.max(0,elapsed-budgetMs),maxSliceOverruns:overruns,clockError,closed:false});
 }
 function inspect(){return Object.freeze({frame,closed,capacity:maxJobs,jobs:Object.freeze([...jobs.values()].map(r=>Object.freeze({id:r.id,state:r.state,deps:Object.freeze(r.deps.slice()),priority:r.priority,estimateMs:r.estimate,slices:r.slices,totalMs:r.totalMs,lastMs:r.lastMs,error:r.error}))) });}
 // Terminal entries remain as dependency evidence. Remove only terminal leaves.
 // ID reuse allowed only after forgetting; host must not reuse stale job IDs.
 function forget(id){guard();const r=jobs.get(id);if(!r||!terminal(r.state)||[...jobs.values()].some(x=>x.deps.includes(id)))return false;return jobs.delete(id);}
 function close(){guard();closed=true;for(const r of jobs.values())if(!terminal(r.state)){r.state='cancelled';r.run=null;}return inspect();}
 return Object.freeze({submit,cancel,runFrame,inspect,forget,close});
}
