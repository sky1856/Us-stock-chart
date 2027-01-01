// M06-10: execution boundary, not a claim of device verification.
const check=(x,msg)=>{if(!x)throw Error(msg);};
const copy=x=>structuredClone(x);
const canonical=x=>x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?'['+x.map(canonical).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
export function createQualityHost({core,config,host}){
 const controller=core.createTierController(config);check(typeof controller.observe==='function'&&typeof host.readTier==='function'&&typeof host.applyTier==='function','quality host');
 let busy=false,revision=0,closed=false;
 async function observe({frames,windowStartMs,windowEndMs,memoryMB,drawCalls,triangles,source='host-measured'}){
  if(busy||closed)return {ok:false,reason:'busy-or-closed'};busy=true;
  try{
   const state=controller.state();if(await host.readTier()!==state.tier)return {ok:false,reason:'tier-readback-mismatch'};
   check(Array.isArray(frames)&&frames.length>0&&frames.every(x=>Number.isFinite(x)&&x>0),'frame samples');
   const sorted=[...frames].sort((a,b)=>a-b),frameMsP95=sorted[Math.ceil(sorted.length*.95)-1];
   const r=controller.observe({evidenceId:'quality-'+(++revision),sceneId:state.sceneId,generation:state.generation,revision,tier:state.tier,source,sampleCount:frames.length,windowMs:windowEndMs-windowStartMs,windowStartMs,windowEndMs,measurements:{frameMsP95,memoryMB,drawCalls,triangles}});
   if(!r.ok||!r.pending)return r;const d=r.pending,{decisionId,sceneId,generation,fromTier,toTier}=d,ack={decisionId,sceneId,generation,fromTier,toTier,authority:'host-applied'};
   try{await host.applyTier(toTier,r.plan);if(await host.readTier()!==toTier)throw Error('tier not applied');return controller.acknowledgeApplied(ack);}
   catch{try{await host.applyTier(fromTier,null);if(await host.readTier()!==fromTier)throw Error('rollback');}catch{return {ok:false,reason:'quality-rollback-failed',pending:d};}controller.cancelPending(ack);return {ok:false,reason:'quality-apply-failed'};}
  }finally{busy=false;}
 }
 return {observe,state:()=>controller.state(),dispose:()=>{if(busy)return false;closed=true;return controller.dispose();}};
}
export function createMemoryHost({core,host}){
 let busy=false,revision=0,lastTick=-1,checkpoint=null;
 async function recover(sample){
  if(busy||sample.tick<=lastTick)return {ok:false,reason:'busy-or-stale'};busy=true;
  try{
   const before=copy(await host.readResources()),rev=++revision;
   const plan=core.planRelease({sample,resources:before,attemptId:'pressure-'+rev,snapshotRevision:rev});if(!plan.ok)return plan;lastTick=sample.tick;
   // Host must perform generation and refcount CAS atomically during release.
   const errors=[];for(const p of plan.plan){try{if(await host.releaseIfUnused(p.id,p.generation)!==true)errors.push(p.id);}catch{errors.push(p.id);}}
   const after=copy(await host.readResources());
   const proof=core.verifyReleaseReadback({plan:plan.plan,before,after,attemptId:plan.attemptId,snapshotRevision:rev,snapshotDigest:plan.snapshotDigest,planDigest:plan.planDigest,sample});
   const cp=core.createCheckpoint({id:'checkpoint-'+rev,sample,resources:after,revision:rev});if(proof.ok&&!errors.length&&cp.ok)checkpoint=cp.checkpoint;
   return {ok:proof.ok&&!errors.length,proof,errors,checkpoint:copy(checkpoint),sufficient:plan.sufficient,shortfallBytes:plan.shortfallBytes};
  }finally{busy=false;}
 }
 async function validateRestore(saved){if(busy||!checkpoint||canonical(saved)!==canonical(checkpoint))return {ok:false,reason:'unknown-checkpoint'};busy=true;try{return core.verifyCheckpointRestore({checkpoint:saved,resources:await host.readResources(),previousRevision:checkpoint.revision});}finally{busy=false;}}
 return {recover,validateRestore};
}
// M08: publication lineage is not simulation time. Only a trusted explicit
// publication can replace a definition; saves merely seek the published world.
export function createStellarContinuity({createStellarWorld,definition,revision=1,day=0}){
 let world=createStellarWorld(definition),rev=revision,d=day,sequence=0;const issued=new Map();check(Number.isSafeInteger(rev)&&rev>0,'revision');world.at(d);
 const save=()=>{check(issued.size<1024,'save ledger full');const record={saveId:++sequence,revision:rev,day:d,definition:copy(world.definition),state:copy(world.at(d))};issued.set(record.saveId,canonical(record));return record;};
 function publish(next,nextRevision){
  if(nextRevision!==rev+1)return false;try{const candidate=createStellarWorld(next);candidate.at(d);world=candidate;rev=nextRevision;issued.clear();return true;}catch{return false;}
 }
 function restore(s){
  try{if(s?.revision!==rev||issued.get(s.saveId)!==canonical(s)||canonical(s.definition)!==canonical(world.definition)||canonical(s.state)!==canonical(world.at(s.day)))return false;d=s.day;return true;}catch{return false;}
 }
 function seek(day){const v=world.at(day);d=day;return v;}
 return {save,publish,restore,seek,view:()=>world.at(d)};
}
// M09: repeated operations + real host capture. No accelerated synthetic
// timestamp can be presented as long-session device evidence.
export async function runSessionCheck({core,host,operations,signal,budget}){
 check(Array.isArray(operations)&&operations.length<=10000&&operations.every(op=>typeof op==='function'),'operations');
 const samples=[],failures=[];const start=await host.capture();samples.push(copy(start));
 for(let i=0;i<operations.length&&!signal?.aborted;i++){
  try{if(await operations[i]()===false)failures.push({i,reason:'operation-false'});}catch{failures.push({i,reason:'operation-error'});}
  samples.push(copy(await host.capture()));
 }
 const report=core.evaluateLongSession({samples,budget:budget??{}});
 return {ok:report.ok&&report.verdict==='stable'&&!failures.length&&!signal?.aborted,report,failures,cancelled:!!signal?.aborted,samples};
}
// M10: a single in-flight playback; every acquired control has a reverse
// cleanup closure. A failed cleanup is surfaced rather than claimed restored.
export function createVideoHost({core,host}){
 let active=null,lastGeneration=0,recovering=false;const retained=[];
 // Failed undo closures are retained in reverse acquisition order. The host
 // cleanup contract must be idempotent; never acquire controls until recovered.
 async function drain(queue){const failed=[];while(queue.length){const u=queue.shift();try{await u.undo();}catch{failed.push(u);}}queue.push(...failed);return failed.map(u=>u.name);}
 async function retryCleanup(){if(active||recovering)return {ok:false,reason:'busy'};recovering=true;try{const errors=await drain(retained);return {ok:errors.length===0,cleanupErrors:errors};}finally{recovering=false;}}
 async function play(request,{firstView=true}={}){
  if(recovering||retained.length)return {ok:false,reason:'cleanup-pending'};
  if(active||request.generation<=lastGeneration)return {ok:false,reason:'busy-or-stale'};
  const plan=core.planWiring(request);if(plan.status==='hold')return {ok:false,reason:'invalid-plan'};
  const controller=new AbortController(),run={controller,start:host.now(),firstView,skipped:false},undos=[];active=run;lastGeneration=request.generation;
  let session=plan.status==='planned'?core.createSession(plan):null,seq=0,outcome='failed',cleanupErrors=[];
  function event(type){if(!session)return;const s=core.stepSession(session,{eventId:'event-'+(++seq),attemptId:plan.attemptId,generation:plan.generation,planDigest:plan.planDigest,type},core.sessionAuthority(session));check(s.status==='session','video state');session=s;}
  const ensure=()=>check(!controller.signal.aborted,'cancelled');
  async function acquire(name,arg){ensure();const undo=await host[name](arg,controller.signal);check(typeof undo==='function','missing cleanup:'+name);undos.push({name,undo});ensure();}
  async function clean(){const queue=undos.splice(0).reverse();const errors=await drain(queue);cleanupErrors.push(...errors);retained.push(...queue);}
  try{
   if(plan.status==='fallback-only'){await host.poster(plan);outcome='fallback';}
   else{
    await acquire('lockInput',plan);await acquire('lockCamera',plan);await acquire('duckAudio',plan.ducking);event('duck');await acquire('bindSubtitles',plan.subtitle);
    // Register stop before invoking playback, so rejection/skip always stops.
    undos.push({name:'stopPlayback',undo:()=>host.stopPlayback()});
    event('play');await host.playback(plan,controller.signal);ensure();event('ended');await host.linger(plan.linger,controller.signal);ensure();event('lingerDone');outcome='completed';
   }
  }catch{
   if(session&&!session.terminal){event('fail');}
   await clean();
   if(!run.skipped&&!controller.signal.aborted){try{await host.poster(plan);outcome='fallback';}catch{outcome='failed';}}
   else outcome=run.skipped?'skipped':'cancelled';
   if(session?.state==='fallback')event('fallbackDone');
  }finally{await clean();active=null;}
  return {ok:cleanupErrors.length===0&&outcome!=='failed',outcome:cleanupErrors.length?'cleanup-pending':outcome,playbackOutcome:outcome,cleanupErrors,session};
 }
 function skip(){if(!active)return false;const r=core.decideSkip({elapsedMs:Math.max(0,Math.floor(host.now()-active.start)),firstView:active.firstView,userRequested:true});if(r.status!=='skip-allowed')return false;active.skipped=true;active.controller.abort();return true;}
 function cancel(){if(!active)return false;active.controller.abort();return true;}
 return {play,skip,cancel,retryCleanup,state:()=>({active:!!active,cleanupPending:retained.length,recovering})};
}
