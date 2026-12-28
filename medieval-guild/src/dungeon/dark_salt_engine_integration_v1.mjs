// Dark Salt Engine integration MVP: trusted isolated host ports only.
// No live game, save, source-edit, feature enablement or deployment authority.
import {createRegistry} from '../rpg/block_assembly_engine_v49.js';
import {createEngineReleaseBinding} from './astra_engine_release_binding_v1.mjs';
export const MODULE_ID='dark_salt_engine_integration_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze(['block_assembly_engine_v49','astra_engine_release_binding_v1'])});
const id=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{1,63}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const version=x=>typeof x==='string'&&/^[0-9]+\.[0-9]+\.[0-9]+$/.test(x)&&x.length<=32;
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x);
function own(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('missing/data field: '+k);return d.value;}
function list(a,max){if(!Array.isArray(a))throw Error('list');const n=own(a,'length');if(!Number.isSafeInteger(n)||n<0||n>max)throw Error('list bound');return Array.from({length:n},(_,i)=>own(a,String(i)));}
function ids(a){const b=list(a,128);if(!b.every(id)||new Set(b).size!==b.length)throw Error('id list');return Object.freeze(b);}
function textError(e){try{return String(e?.message??e).slice(0,180)}catch{return 'unprintable error'}}
function exactPairs(a,max){const m=new Map();for(const x of list(a,max)){const k=own(x,'id'),v=own(x,'version');if(!id(k)||!version(v)||m.has(k))throw Error('identity');m.set(k,v);}return m;}
function normalize(manifest){
 const build=own(manifest,'build'),manifestId=own(manifest,'id');
 if(!sha(build)||!id(manifestId))throw Error('manifest identity');
 const rows=new Map();
 for(const x of list(own(manifest,'modules'),256)){
  const key=own(x,'id'),ver=own(x,'version'),layer=own(x,'layer'),deps=ids(own(x,'dependsOn')),conflicts=ids(own(x,'conflicts'));
  const capability=ids(own(x,'capabilities')),hostApi=own(x,'hostApi'),apiVersion=own(x,'apiVersion'),approved=own(x,'approved'),defaultOff=own(x,'defaultOff'),requiresDevice=own(x,'requiresDevice');
  if(!id(key)||!version(ver)||rows.has(key)||!Number.isInteger(layer)||layer<1||layer>5||deps.includes(key)||conflicts.includes(key)||!id(hostApi)||!version(apiVersion)||![approved,defaultOff,requiresDevice].every(v=>typeof v==='boolean'))throw Error('module descriptor');
  rows.set(key,Object.freeze({id:key,version:ver,layer,dependsOn:deps,conflicts,capabilities:capability,hostApi,apiVersion,approved,defaultOff,requiresDevice}));
 }
 if(!rows.size)throw Error('empty manifest');
 // Reuse actual assembly registry for DAG validation and order; descriptors use inert pure blocks.
 const registry=createRegistry([...rows.values()].map(r=>({id:r.id,labelKo:'엔진',version:1,inputs:{},outputs:{ready:'boolean'},dependsOn:r.dependsOn,effect:'pure',run:()=>({ok:true,outputs:{ready:true}})})));
 if(!registry.ok)throw Error('registry:'+registry.reason);
 for(const r of rows.values())for(const c of r.conflicts)if(!rows.has(c))throw Error('unknown conflict:'+c);
 return {build,manifestId,rows,order:registry.registry.order};
}
function inventory(raw,build){
 if(own(raw,'build')!==build||own(raw,'scope')!=='isolated')throw Error('inventory scope/build');
 const installed=exactPairs(own(raw,'installed'),256),apis=exactPairs(own(raw,'apis'),128),caps=new Set(ids(own(raw,'capabilities'))),requested=new Set(ids(own(raw,'requested')));
 return {installed,apis,caps,requested};
}
// Process-local guard only: the trusted host still needs workspace-wide fencing
// across unregistered wrappers, workers, tabs and independently loaded modules.
const hostGuards=new WeakMap();
function hostGuard(host){
 let g=hostGuards.get(host);
 if(!g){g={busy:false,quarantined:false,failedModules:new Map()};hostGuards.set(host,g);}
 return g;
}
// Trusted host composition only. Register each fresh wrapper before use.
// All aliases share the same busy flag, quarantine and failed module set.
// Never replace an existing guard: serial engines retain it in a closure.
// The caller owns the workspace identity. No inference from build or inventory.
export function registerIntegrationHostAlias(owner,alias){
 for(const port of [owner,alias]){
  if(!port||typeof port.inventory!=='function'||typeof port.begin!=='function')
   throw Error('host ports');
 }
 const guard=hostGuard(owner);
 const previous=hostGuards.get(alias);
 if(previous&&previous!==guard)throw Error('host already bound');
 hostGuards.set(alias,guard);
 return alias;
}
// Wave executor shares this exact module's guard with serial plan/run.
// No cross-realm or external-host ownership is claimed.
export function acquireIntegrationWaveLease(host){
 const g=hostGuard(host);
 if(g.busy)return Object.freeze({ok:false,reason:'host-busy'});
 if(g.quarantined||g.failedModules.size)return Object.freeze({ok:false,reason:'host-reconciliation'});
 g.busy=true;let active=true;
 return Object.freeze({ok:true,
  hold(){if(!active)return false;g.quarantined=true;return true;},
  release(){if(!active)return false;active=false;g.busy=false;return true;}
 });
}
function sameSet(a,b){return a.size===b.size&&[...a].every(k=>b.has(k));}
function sameMap(a,b){return a.size===b.size&&[...a].every(([k,v])=>b.get(k)===v);}
function samePolicy(a,b){return sameSet(a.requested,b.requested)&&sameSet(a.caps,b.caps)&&sameMap(a.apis,b.apis);}
export function createDarkSaltEngine(manifest,host){
 const m=normalize(manifest);if(!host||typeof host.inventory!=='function'||typeof host.begin!=='function')throw Error('host ports');
 const guard=hostGuard(host);let running=false,fatal=false;const failures=new Map();
 function quarantine(){fatal=true;guard.quarantined=true;}
 // A clean rollback does not authorize a retry. Until a trusted repair
 // admission contract exists, retain a conservative per-host module-ID hold
 // even when a caller supplies a different version or manifest.
 function rememberFailure(id,failure){
  failures.set(id,failure);
  if(!guard.failedModules.has(id)){
   if(guard.failedModules.size>=256){quarantine();return;}
   guard.failedModules.set(id,failure);
  }
 }
 const result=(rows)=>Object.freeze({engine:'Dark Salt Engine',build:m.build,manifestId:m.manifestId,scope:'isolated',authorized:false,productionApplied:false,rows:Object.freeze(rows.map(Object.freeze))});
 function exactInstalled(actual, expected){
  return actual.size===expected.size&&[...expected].every(k=>actual.get(k)===m.rows.get(k).version);
 }
 function makePlan(inv){
  const state=new Map(),out=[];
  for(const k of inv.requested)if(!m.rows.has(k))throw Error('unknown request:'+k);
  for(const [k,v] of inv.installed)if(!m.rows.has(k)||m.rows.get(k).version!==v)throw Error('unregistered or mismatched installed:'+k);
  const proposed=new Set([...inv.installed.keys(),...inv.requested]);
  for(const k of m.order){
   const r=m.rows.get(k);let status='candidate',reason=null;
   if(guard.quarantined&&(inv.installed.has(k)||inv.requested.has(k))){status='hold';reason='rollback-failed';}
   else if(!inv.installed.has(k)&&!inv.requested.has(k)){status='not-requested';}
   else if(fatal){status='hold';reason='rollback-failed';}
   else if(guard.failedModules.has(k)){status='hold';reason='quarantined';}
   else if(!r.approved){status='hold';reason='unapproved';}
   else if(r.defaultOff){status='hold';reason='default-off';}
   else if(r.requiresDevice){status='hold';reason='device-evidence-required';}
   else if(inv.apis.get(r.hostApi)!==r.apiVersion){status='hold';reason='host-api';}
   else if(r.capabilities.some(c=>!inv.caps.has(c))){status='hold';reason='capability';}
   else if([...proposed].some(c=>c!==k&&(r.conflicts.includes(c)||m.rows.get(c).conflicts.includes(k)))){status='hold';reason='conflict';}
   else if(inv.installed.has(k)&&r.dependsOn.some(d=>!inv.installed.has(d))){status='hold';reason='installed-inconsistent';}
   else if(r.dependsOn.some(d=>!['candidate','already-applied'].includes(state.get(d)))){status='hold';reason='dependency';}
   else if(inv.installed.has(k)){status='already-applied';}
   state.set(k,status);out.push({id:k,version:r.version,layer:r.layer,status,reason});
  }
  // Report inconsistent installed state, but never modify it automatically.
  for(const row of out)if(row.status==='already-applied'){
   const r=m.rows.get(row.id);
   if(r.dependsOn.some(d=>!inv.installed.has(d))||[...inv.installed.keys()].some(c=>c!==row.id&&(r.conflicts.includes(c)||m.rows.get(c).conflicts.includes(row.id)))){row.status='hold';row.reason='installed-inconsistent';}
  }
  if(out.some(x=>inv.installed.has(x.id)&&x.status==='hold'))for(const row of out)if(row.status==='candidate'){row.status='hold';row.reason='installed-inconsistent';}
  return out;
 }
 async function plan(){if(guard.busy)throw Error('integration busy');guard.busy=true;try{return result(makePlan(inventory(await host.inventory(),m.build)));}finally{guard.busy=false;}}
 async function run(){
  if(guard.busy)throw Error('integration busy');guard.busy=true;running=true;
  try{
   const inv=inventory(await host.inventory(),m.build),rows=makePlan(inv),done=new Set(inv.installed.keys());
   function invalidateSnapshot(){
    quarantine();
    for(const previous of rows){
     if(previous.status==='applied-isolated'||previous.status==='already-applied'){
      previous.status='hold';
      previous.reason='inventory-unconfirmed';
     }
    }
   }
   for(const row of rows){
    if(row.status!=='candidate')continue;
    const r=m.rows.get(row.id);
    if(fatal||guard.quarantined||r.dependsOn.some(d=>!done.has(d))){row.status='hold';row.reason=(fatal||guard.quarantined)?'rollback-failed':'dependency-failed';continue;}
    // Revalidate before begin: no transaction exists yet, so do not call rollback.
    try{const before=inventory(await host.inventory(),m.build);if(!samePolicy(before,inv)||!exactInstalled(before.installed,done))throw Error('inventory or policy drift');}
    catch(e){invalidateSnapshot();row.status='hold';row.reason='inventory-drift';row.failure=Object.freeze({key:m.build+':'+r.id+':'+r.version+':preflight',stage:'preflight',reason:textError(e),rollbackOk:false});rememberFailure(r.id,row.failure);continue;}
    let tx=null,stage='begin';
    try{
     tx=await host.begin(Object.freeze({build:m.build,id:r.id,version:r.version,scope:'isolated'}));
     if(!tx||!['stage','verify','commit','rollback'].every(k=>typeof tx[k]==='function'))throw Error('transaction contract');
     stage='stage';if(await tx.stage()!==true)throw Error('stage not acknowledged');
     stage='verify';
     // Reuse exact-build binding for unique source/scenario/reference evidence.
     const binding=createEngineReleaseBinding({build:m.build,id:r.id,requirements:[{id:'regression',target:'isolated',scenario:'module-regression',source:'host'}]});
     const evidence=await tx.verify();
     if(binding.evaluate(evidence).status!=='reported-complete')throw Error('regression not passed');
     stage='precommit';const beforeCommit=inventory(await host.inventory(),m.build);if(!samePolicy(beforeCommit,inv)||!exactInstalled(beforeCommit.installed,done))throw Error('inventory or policy drift');
     stage='commit';if(await tx.commit()!==true)throw Error('commit not acknowledged');
     stage='confirm';
     const after=inventory(await host.inventory(),m.build);
     if(!samePolicy(after,inv)||!exactInstalled(after.installed,new Set([...done,r.id])))throw Error('inventory or policy confirmation');
     done.add(r.id);row.status='applied-isolated';
    }catch(e){
     const reason=textError(e);
     // begin contract: if begin throws before returning a transaction, host may
     // have mutated state; fail closed rather than assume rollback succeeded.
     let rollbackAck=null,rollbackError=null,inventoryRestored=false;
     try{
      const rollback=tx?.rollback;
      if(typeof rollback!=='function')rollbackError='rollback unavailable';
      else{
       rollbackAck=false;
       rollbackAck=await Reflect.apply(rollback,tx,[])===true;
       if(!rollbackAck)rollbackError='rollback not acknowledged';
       else{
        const after=inventory(await host.inventory(),m.build);
        inventoryRestored=samePolicy(after,inv)&&exactInstalled(after.installed,done);
        if(!inventoryRestored)rollbackError='inventory or policy drift';
       }
      }
     }catch(error){rollbackError=textError(error)||'empty exception';}
     const rollbackOk=rollbackAck===true&&inventoryRestored;
     if(!rollbackOk)invalidateSnapshot();
     const failure=Object.freeze({key:m.build+':'+r.id+':'+r.version+':'+stage,stage,reason,
      rollbackOk,rollbackAck,rollbackError,inventoryRestored});
     rememberFailure(r.id,failure);row.status=rollbackOk?'failed-rolled-back':'failed-quarantined';row.reason=stage;row.failure=failure;
    }
   }
   return result(rows);
  }finally{running=false;guard.busy=false;}
 }
 return Object.freeze({plan,run,diagnostics:()=>Object.freeze({fatal:fatal||guard.quarantined,failures:Object.freeze([...failures.values()]),hostFailedModules:Object.freeze([...guard.failedModules.keys()]),authorized:false})});
}
