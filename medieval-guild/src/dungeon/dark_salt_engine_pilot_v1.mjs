// Dark Salt Engine isolated pilot: actual core factories, no live game or save access.
import * as Lifecycle from './astra_lifecycle_core_v49.js';
import * as Resource from './astra_resource_core_v49.js';
import * as Scheduler from './astra_frame_work_scheduler_v49.js';
const api='isolated_pilot_api', apiVersion='1.0.0';
const ensure=(v,msg)=>{if(v!==true)throw Error(msg);};
function lifecycle(){
 // stage() registers the block. Only verify() starts it and requires disposal.
 const core=Lifecycle.createLifecycleCore();let ticks=0,initialized=0,disposed=0;
 core.register({id:'pilot',init:()=>{initialized++;return 0;},update:()=>{ticks++;},dispose:()=>{disposed++;}});
 return {probe(){ensure(core.start({}).blocks[0].active,'lifecycle start');ensure(core.update(.016,{}).ran[0]==='pilot'&&ticks===1,'lifecycle update');return true;},close(){const r=core.stop();return r.errors.length===0&&disposed===initialized;}};
}
function resource(){
 const core=Resource.createResourceCore({gpuBudget:16,cpuBudget:16});let disposed=0;
 return {probe(){const r=core.admit({id:'pilot',resource:{},gpuBytes:8,cpuBytes:4,dispose(){disposed++;}});ensure(r.ok,'resource admit');try{ensure(core.inspect().gpuBytes===8&&core.inspect().cpuBytes===4,'resource accounting');}finally{r.lease.release();}ensure(core.evict('pilot')&&disposed===1&&core.inspect().gpuBytes===0,'resource release');return true;},close(){return core.close().complete;}};
}
function scheduler(){
 let ticks=0,clock=0;const core=Scheduler.createFrameWorkScheduler({now:()=>clock,maxJobs:4,maxSlices:2,maxSliceMs:1});
 return {probe(){ensure(core.submit({id:'pilot',estimateMs:.1,run(){ticks++;clock+=.1;return {done:true};}}).ok,'scheduler submit');const r=core.runFrame({budgetMs:1});ensure(r.ran===1&&ticks===1&&r.clockError===null,'scheduler run');ensure(core.forget('pilot'),'scheduler retire');return true;},close(){return core.close().closed===true;}};
}
const entries=Object.freeze([{meta:Lifecycle.BLOCK_META,make:lifecycle},{meta:Resource.BLOCK_META,make:resource},{meta:Scheduler.BLOCK_META,make:scheduler}].map(Object.freeze));
export function createDarkSaltPilot({build,requested=[],faultId=null}={}){
 if(typeof build!=='string'||!/^[0-9a-f]{40}$/.test(build))throw Error('build');
 const byId=new Map(entries.map(x=>[x.meta.id,x]));
 if(!Array.isArray(requested)||requested.length>entries.length||new Set(requested).size!==requested.length||requested.some(k=>!byId.has(k))||(faultId!==null&&!byId.has(faultId)))throw Error('pilot request');
 const targets=Object.freeze(requested.slice()),active=new Map();
 let closed=false,pending=null,seq=0;
 const manifest=Object.freeze({build,id:'dark_salt_pilot_manifest',modules:Object.freeze(entries.map(({meta})=>Object.freeze({id:meta.id,version:meta.version,layer:1,dependsOn:Object.freeze([...meta.deps]),conflicts:Object.freeze([]),capabilities:Object.freeze([]),hostApi:api,apiVersion,approved:true,defaultOff:false,requiresDevice:false})))});
 // Approval above is only for isolated CPU probes. Never use this manifest for production.
 const inventory=()=>({build,scope:'isolated',installed:[...active].map(([id,v])=>({id,version:v.version})),apis:[{id:api,version:apiVersion}],capabilities:[],requested:[...targets]});
 const host=Object.freeze({inventory,begin(spec){
  const entry=byId.get(spec.id);
  if(closed||pending||!entry||!targets.includes(spec.id)||active.has(spec.id)||spec.build!==build||spec.scope!=='isolated'||spec.version!==entry.meta.version)throw Error('pilot begin');
  const token={id:spec.id,version:spec.version,instance:null,phase:'begun',passed:false};pending=token;
  const valid=()=>!closed&&pending===token;
  return Object.freeze({
   stage(){if(!valid()||token.phase!=='begun')return false;token.instance=entry.make();token.phase='staged';return true;},
   verify(){if(!valid()||token.phase!=='staged')throw Error('pilot verify');let pass=false;try{pass=token.instance.probe()===true&&faultId!==token.id;}catch{}token.passed=pass;token.phase='verified';return {build,manifestId:token.id,records:[{id:'regression',build,target:'isolated',scenario:'module-regression',source:'host',status:pass?'pass':'fail',reference:'pilot:'+token.id+':'+(++seq)}]};},
   commit(){if(!valid()||token.phase!=='verified'||!token.passed)return false;active.set(token.id,token);token.phase='committed';pending=null;return true;},
   rollback(){if(token.phase==='rolled-back')return true;if(pending!==token&&active.get(token.id)!==token)return false;let ok=false;try{ok=!token.instance||token.instance.close()===true;}catch{}if(!ok)return false;if(active.get(token.id)===token)active.delete(token.id);if(pending===token)pending=null;token.phase='rolled-back';return true;}
  });
 }});
 function close(){
  if(pending)return false;closed=true;let ok=true;
  for(const [key,t] of active){try{if(t.instance.close()===true)active.delete(key);else ok=false;}catch{ok=false;}}
  return ok;
 }
 return Object.freeze({manifest,host,close,inspect:()=>Object.freeze({scope:'isolated',active:active.size,pending:!!pending,closed,productionApplied:false,authorized:false})});
}
