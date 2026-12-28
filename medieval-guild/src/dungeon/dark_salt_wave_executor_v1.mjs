// Isolated wave executor. Asynchronous preparation only; commit is serial.
// Trusted host must enforce independent staging domains, exclusive inventory,
// and eventual settlement of every call. Deadline/cancel stops forward work;
// it does not forcibly interrupt host calls. Keep lease until drain, and HOLD
// after any in-flight cancellation. No live writes or release authority.
import {createDarkSaltEngine,acquireIntegrationWaveLease} from './dark_salt_engine_integration_v1.mjs';
import {planIntegrationWaves} from './dark_salt_parallel_plan_v1.mjs';
import {createEngineReleaseBinding} from './astra_engine_release_binding_v1.mjs';
export const MODULE_ID='dark_salt_wave_executor_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze(['dark_salt_engine_integration_v1','dark_salt_parallel_plan_v1','astra_engine_release_binding_v1'])});
const id=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{1,63}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const ver=x=>typeof x==='string'&&x.length<=32&&/^[0-9]+\.[0-9]+\.[0-9]+$/.test(x);
const own=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field:'+k);return d.value;};
function list(a,max){if(!Array.isArray(a))throw Error('list');const n=own(a,'length');if(!Number.isSafeInteger(n)||n<0||n>max)throw Error('length');return Array.from({length:n},(_,i)=>own(a,String(i)));}
function ids(a){const v=list(a,128);if(!v.every(id)||new Set(v).size!==v.length)throw Error('id list');return Object.freeze(v);}
function pairs(a,max){const m=new Map();for(const v of list(a,max)){const k=own(v,'id'),version=own(v,'version');if(!id(k)||!ver(version)||m.has(k))throw Error('pair');m.set(k,version);}return [...m].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([id,version])=>Object.freeze({id,version}));}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sortedPairs=m=>[...m].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([id,version])=>({id,version}));
function err(e){try{return String(e?.message??e).slice(0,180)}catch{return 'unprintable error'}}
// Local correlation only; not a trusted host transaction identity.
let attemptSequence=0n;
const defaultClock=typeof performance!=='undefined'&&typeof performance.now==='function'?performance.now.bind(performance):Date.now;
export function createIntegrationWaveExecutor(manifest,host,{partitions=[],maxWidth=4,timeoutMs=30000,now=defaultClock}={}){
 if(timeoutMs!==null&&(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>3600000))throw Error('timeoutMs');
 if(typeof now!=='function')throw Error('clock');
 if(!host||typeof host.inventory!=='function'||typeof host.begin!=='function')throw Error('host');
 // Snapshot descriptor values before asynchronous host calls; caller cannot alter the graph mid-run.
 const m=Object.freeze({build:own(manifest,'build'),id:own(manifest,'id'),modules:Object.freeze(list(own(manifest,'modules'),256).map(x=>Object.freeze({
  id:own(x,'id'),version:own(x,'version'),layer:own(x,'layer'),dependsOn:ids(own(x,'dependsOn')),conflicts:ids(own(x,'conflicts')),capabilities:ids(own(x,'capabilities')),hostApi:own(x,'hostApi'),apiVersion:own(x,'apiVersion'),approved:own(x,'approved'),defaultOff:own(x,'defaultOff'),requiresDevice:own(x,'requiresDevice')
 })))});
 const modules=new Map(m.modules.map(x=>[x.id,x]));
 const descriptors=Object.freeze(list(partitions,256).map(x=>Object.freeze({id:own(x,'id'),domain:own(x,'domain'),locks:ids(own(x,'locks'))})));
 const parallel=host.parallelIsolation==='independent-staging-v1';
 const width=parallel?maxWidth:1;
 const inventoryFn=host.inventory.bind(host),beginFn=host.begin.bind(host);
 let current=null,promise=null,work=null,stopResolve=null,stopReport=null,activeLease=null,timer=null,finished=false;
 let attemptId=null,startedAt=null,lastTime=null,clockFault=false;
 function sample(){
  try{const v=now();if(!Number.isFinite(v)||(lastTime!==null&&v<lastTime))throw Error('clock');lastTime=v;return v;}
  catch{clockFault=true;return null;}
 }
 function observeDeadline(){
  if(timeoutMs===null||stopReport)return;
  const v=sample();
  if(clockFault||startedAt===null||v-startedAt>=timeoutMs)stop('timeout');
 }
 function clearDeadline(){if(timer!==null){clearTimeout(timer);timer=null;}}
 function checkpoint(){observeDeadline();if(stopReport)throw Error(stopReport.error);}
 // Reading a host method may itself cancel the run or consume the deadline.
 // Recheck after lookup and invoke that exact function with its original receiver.
 // Rollback intentionally remains available after stopping.
 function dispatch(tx,method){
  const fn=tx[method];
  checkpoint();
  return Reflect.apply(fn,tx,[]);
 }
 const coordinator=createDarkSaltEngine(m,{inventory:()=>current,begin(){throw Error('plan only')}});
 async function read(){
  const raw=await inventoryFn();
  if(own(raw,'build')!==m.build||own(raw,'scope')!=='isolated')throw Error('inventory identity');
  return Object.freeze({build:m.build,scope:'isolated',installed:Object.freeze(pairs(own(raw,'installed'),256)),apis:Object.freeze(pairs(own(raw,'apis'),128)),capabilities:Object.freeze([...ids(own(raw,'capabilities'))].sort()),requested:Object.freeze([...ids(own(raw,'requested'))].sort())});
 }
 const policy=x=>[x.apis,x.capabilities,x.requested];
 const report=(status,rows,waves,error=null,incident=null)=>Object.freeze({schema:'darksalt.wave-execution.v1',attemptId,build:m.build,manifestId:m.id,scope:'isolated',status,rows:Object.freeze(rows.map(x=>Object.freeze({...x}))),waves:Object.freeze(waves.map(x=>Object.freeze({...x}))),error,incident,parallelMode:parallel?'host-declared':'serial',hostIsolationVerified:false,attested:false,authorized:false,productionApplied:false});
 function incident(stage,reason){return Object.freeze({stage,reason:reason||'empty exception',scope:'host',repairEligible:false});}
 function stop(kind){
  if(!promise||finished||stopReport)return false;
  clearDeadline();
  if(activeLease)activeLease.hold();
  const reason=kind==='timeout'?(clockFault?'execution clock invalid':'execution deadline exceeded'):'execution cancelled';
  const touched=!!activeLease;
  const base=report(touched?'execution-hold':'stopped-before-start',[],[],reason,touched?incident('execution-hold',reason):null);
  stopReport=Object.freeze({...base,stopKind:kind,hostTouched:touched,completionUnknown:touched,drainRequired:touched});
  stopResolve(stopReport);return true;
 }
 async function execute(){
  observeDeadline();if(stopReport){finished=true;return stopReport;}
  const lease=acquireIntegrationWaveLease(host);
  if(!lease.ok){finished=true;const reason=lease.reason==='host-busy'?'host busy':'host reconciliation required';return report('execution-hold',[],[],reason,incident(lease.reason,reason));}
  activeLease=lease;
  let rows=[],waves=[],initial=null;
  try{
   checkpoint();current=await read();checkpoint();initial=policy(current);
   const first=await coordinator.plan();checkpoint();rows=first.rows.map(x=>({...x}));
   const plan=planIntegrationWaves(m,first,descriptors,width);
   const installed=new Map(current.installed.map(x=>[x.id,x.version]));
   const assertState=async expected=>{
    current=await read();
    if(!same(current.installed,sortedPairs(expected))||!same(policy(current),initial))throw Error('inventory or policy drift');
   };
   // Waves record historical commits. Row success requires a confirmed
   // workspace snapshot, including the policy and pre-existing modules.
   async function confirmSnapshot(expected){
    try{await assertState(expected);}
    catch(error){
     for(const row of rows){
      if(row.status==='applied-isolated'||row.status==='already-applied'){
       row.status='hold';
       row.reason='inventory-unconfirmed';
      }
     }
     throw error;
    }
   }
   for(const wave of plan.waves){
    // Prior wave must be fully committed and visible before new preparation.
    checkpoint();await confirmSnapshot(installed);checkpoint();
    const fresh=await coordinator.plan();checkpoint();
    if(wave.ids.some(k=>fresh.rows.find(r=>r.id===k)?.status!=='candidate'))throw Error('candidate changed');
    const before=new Map(installed),working=new Map(installed);
    const recs=wave.ids.map(k=>({id:k,beginAttempted:false,tx:null,stage:'begin',failure:null,prepared:false,committed:false}));
    async function prepare(r){
     const mod=modules.get(r.id);
     try{
      checkpoint();r.beginAttempted=true;r.tx=await beginFn(Object.freeze({build:m.build,id:r.id,version:mod.version,scope:'isolated'}));checkpoint();
      if(!r.tx||!['stage','verify','commit','rollback'].every(k=>typeof r.tx[k]==='function'))throw Error('transaction contract');
      checkpoint();r.stage='stage';if(await dispatch(r.tx,'stage')!==true)throw Error('stage not acknowledged');checkpoint();
      r.stage='verify';const binding=createEngineReleaseBinding({build:m.build,id:r.id,requirements:[{id:'regression',target:'isolated',scenario:'module-regression',source:'host'}]});
      checkpoint();const evidence=await dispatch(r.tx,'verify');checkpoint();if(binding.evaluate(evidence).status!=='reported-complete')throw Error('regression not passed');
      r.prepared=true;
     }catch(e){r.failure=err(e);}
    }
    // Every preparation settles before any commit or rollback starts.
    await Promise.all(recs.map(prepare));observeDeadline();
    let problem=stopReport?.error??recs.find(r=>!r.prepared)?.failure??null, committing=null, sharedFailure=false;
    if(problem===null){
     try{
      checkpoint();await assertState(before);checkpoint();
      for(const r of recs){
       checkpoint();committing=r;r.stage='commit';if(await dispatch(r.tx,'commit')!==true)throw Error('commit not acknowledged:'+r.id);
       r.committed=true;working.set(r.id,modules.get(r.id).version);checkpoint();
       checkpoint();r.stage='confirm';await assertState(working);checkpoint();
      }
     }catch(e){problem=err(e);if(committing)committing.failure=problem;else sharedFailure=true;}
    }
    if(problem!==null){
     let clean=true,inventoryRestored=false,cleanupIncident=null;
     // Begin failure without a returned transaction is never assumed clean.
     for(const r of recs.slice().reverse()){
      r.rollbackAck=null;r.rollbackError=null;
      // A sibling can stop the wave before this transaction is dispatched.
      // Only an attempted begin with no transaction has unknown side effects.
      if(!r.beginAttempted)continue;
      try{
       const rollback=r.tx?.rollback;
       if(typeof rollback!=='function')r.rollbackError='rollback unavailable';
       else{
        r.rollbackAck=await Reflect.apply(rollback,r.tx,[])===true;
        if(!r.rollbackAck)r.rollbackError='rollback not acknowledged';
       }
      }catch(e){r.rollbackAck=false;r.rollbackError=err(e)||'empty exception';}
      observeDeadline();if(r.rollbackAck!==true)clean=false;
     }
     try{await confirmSnapshot(before);inventoryRestored=true;}
     catch(error){
      clean=false;
      cleanupIncident=incident('rollback-inventory',err(error));
     }
     observeDeadline();
     for(const r of recs){
      const row=rows.find(x=>x.id===r.id);
      if(!r.beginAttempted){row.status='hold';row.reason='not-started';continue;}
      const stage=r.failure!==null?r.stage:sharedFailure?'wave-inventory':'wave-aborted';
      const reason=(r.failure!==null?r.failure:sharedFailure?problem:'peer failure; wave rolled back')||'empty exception';
      row.status=clean?'failed-rolled-back':'failed-quarantined';row.reason=stage;
      row.failure=Object.freeze({key:m.build+':'+r.id+':'+modules.get(r.id).version+':'+stage,stage,reason,rollbackOk:clean,rollbackAck:r.rollbackAck,rollbackError:r.rollbackError,inventoryRestored});
     }
     for(const row of rows)if(row.status==='candidate'){row.status='hold';row.reason=clean?'replan-required':'rollback-failed';}
     waves.push({index:wave.index,mode:wave.mode,ids:wave.ids,status:clean?'rolled-back':'quarantined',error:problem,inventoryRestored,rollbackReceipts:Object.freeze(recs.map(r=>Object.freeze({id:r.id,beginAttempted:r.beginAttempted,rollbackAck:r.rollbackAck,rollbackError:r.rollbackError})))});
     lease.hold();
     return report(clean?'replan-required':'cleanup-hold',rows,waves,problem,cleanupIncident??(sharedFailure?incident('wave-inventory',problem):null));
    }
    for(const r of recs){installed.set(r.id,modules.get(r.id).version);const row=rows.find(x=>x.id===r.id);row.status='applied-isolated';row.reason=null;}
    waves.push({index:wave.index,mode:wave.mode,ids:wave.ids,status:'committed-isolated'});
   }
   checkpoint();const selected=new Set(current.requested);
   const status=rows.some(r=>r.status==='hold'||r.failure||!['applied-isolated','already-applied','not-requested'].includes(r.status)||selected.has(r.id)&&r.status==='not-requested')?'partial-or-held':waves.length?'applied-isolated':'no-work';
   return report(status,rows,waves);
  }catch(e){observeDeadline();lease.hold();for(const r of rows)if(r.status==='candidate'){r.status='hold';r.reason='execution-hold';}const reason=err(e)||'empty exception';return report('execution-hold',rows,waves,reason,incident('execution-hold',reason));}
  finally{finished=true;activeLease=null;lease.release();}
 }
 return Object.freeze({
  run(){
   if(!promise){
    attemptId='local-wave-'+String(++attemptSequence);
    const stopped=new Promise(resolve=>{stopResolve=resolve;});
    work=Promise.resolve().then(execute).finally(()=>{finished=true;clearDeadline();});
    promise=Promise.race([work,stopped]);
    // Publish both promises before calling the host clock. It may reenter
    // run() or cancel() synchronously, even on the first sample.
    if(timeoutMs!==null){
     startedAt=sample();
     if(!stopReport){
      timer=setTimeout(()=>stop('timeout'),timeoutMs);
      observeDeadline();
     }
    }
   }
   return promise;
  },
  cancel(){return stop('cancel');},
  // A stopped public result is final, not a claim of rollback success.
  // Drain may remain pending indefinitely if the host never settles.
  drain(){return work;},
  inspect(){return Object.freeze({phase:!promise?'ready':finished?'settled':stopReport?'draining':'running',attemptId,stopKind:stopReport?.stopKind??null,authorized:false,productionApplied:false});}
 });
}
