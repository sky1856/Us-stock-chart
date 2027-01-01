// M03-05: host execution adapters, using the original MUSE decisions.
// Trusted host functions acquire handles, release them, and atomically activate.
const check=(x,msg)=>{if(!x)throw Error(msg);};
const hash=x=>{let h=2166136261;for(const c of JSON.stringify(x))h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(16).padStart(8,'0');};
const releaseAll=async handles=>{const failed=[];while(handles.length){const h=handles.pop();try{await h.release();}catch{failed.push(h);}}handles.push(...failed.reverse());return failed.length;};
// Inspection uses decoded mesh data and pixel bytes, not just filenames.
// Expected pin weights: one finite value [0,1] per cloth vertex; material IDs
// are single-channel decoded bytes, not normalized or color-corrected RGB.
export function inspectModel(decoded){
 if(!decoded||typeof decoded!=='object')return {ok:false,errors:['decoded-missing']};
 const {meshes,materialId}=decoded;
 const errors=[],seen=new Set();if(!Array.isArray(meshes)||!meshes.length)return {ok:false,errors:['mesh-list']};
 let armor=0,cloth=0;
 for(const m of meshes){
  if(typeof m?.name!=='string'||seen.has(m.name)||!Number.isSafeInteger(m.vertexCount)||m.vertexCount<1){errors.push('mesh');continue;}seen.add(m.name);
  if(m.name.startsWith('armor_'))armor++;
  if(m.name.startsWith('cloth_')){cloth++;const w=m.pin_weights;if(!(Array.isArray(w)||w instanceof Float32Array)||w.length!==m.vertexCount||Array.from(w).some(x=>!Number.isFinite(x)||x<0||x>1))errors.push('pin_weights:'+m.name);}
 }
 if(!armor)errors.push('armor_missing');if(!cloth)errors.push('cloth_missing');
 const {width,height,pixels,name}=materialId??{};
 if(name!=='material_id.png'||!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>16777216||!(pixels instanceof Uint8Array)||pixels.length!==width*height||pixels.some(x=>x>4))errors.push('material_id');
 return {ok:errors.length===0,errors};
}
export function createSceneHost({createAssetLoadContract,evaluateCatalogGate,evaluateSceneAssetAdmission,host}){
 check([createAssetLoadContract,evaluateCatalogGate,evaluateSceneAssetAdmission,host?.load,host?.activate,host?.wait,host?.now].every(f=>typeof f==='function'),'host config');
 let generation=0,active=null,pending=null,closed=false;const retained=[];
 async function open({sceneId,catalog,allowlist=[],assets,maxRetries=1,baseDelayMs=20,maxDelayMs=200}){
  if(closed||pending||retained.length)return {ok:false,reason:'busy-or-closed-or-cleanup'};
  const g=++generation,controller=new AbortController(),attempt={controller,g};pending=attempt;const handles=[],core=createAssetLoadContract();
  const alive=()=>!closed&&pending===attempt&&!controller.signal.aborted;const ensure=()=>check(alive(),'cancelled');
  try{
   ({catalog,allowlist,assets}=structuredClone({catalog,allowlist,assets}));
   const gate=evaluateCatalogGate({assets:catalog,allowlist});check(gate.ok,'catalog gate');
   const normal=new Set(catalog.filter(x=>x.status==='normal').map(x=>x.id));
   const place=gate.decisions.filter(x=>x.place).map(x=>x.id),approved=new Set(place);
   check(Array.isArray(assets)&&assets.every(a=>approved.has(a.id)&&(!a.fallbackId||normal.has(a.fallbackId))),'unapproved asset');
   // Caution assets must use the catalog-authorized fallback, not an arbitrary one.
   for(const a of assets){const d=gate.decisions.find(x=>x.id===a.id);if(d.status==='caution')check(a.kind==='optional'&&a.fallbackId===d.fallbackId,'caution fallback');}
   const planAssets=assets.map(({id,kind,fallbackId})=>fallbackId?{id,kind,fallbackId}:{id,kind});
   const plan=core.plan({sceneId,generation:g,nowMs:host.now(),maxRetries,baseDelayMs,maxDelayMs,assets:planAssets});check(plan.ok,'load plan');
   const bind={sceneId,sceneToken:'scene-'+g,planId:'plan-'+g,planDigest:hash(planAssets),attemptId:'attempt-'+g,generation:g,catalogDigest:gate.digest};
   const requiredIds=assets.filter(a=>a.kind==='required').map(a=>a.id),optionalIds=assets.filter(a=>a.kind==='optional').map(a=>a.id),placedIds=assets.map(a=>a.id);
   const requiredLoadedIds=[],optionalLoadedIds=[],fallbackIds=[];
   const decision=(phase,receiptId)=>evaluateSceneAssetAdmission({...bind,loadReceiptId:receiptId,
    caution:{...bind,digest:gate.digest,placeIds:place,quarantinedIds:gate.decisions.filter(x=>!x.place&&x.status==='caution').map(x=>x.id),blockedIds:gate.decisions.filter(x=>!x.place&&x.status!=='caution').map(x=>x.id)},
    placement:{...bind,digest:hash(placedIds),placedIds,violationCount:0},
    load:{...bind,digest:hash([phase,requiredLoadedIds,optionalLoadedIds,fallbackIds]),phase,requiredIds,optionalIds,requiredLoadedIds,optionalLoadedIds,fallbackIds,receiptId}});
   check(decision('plan',null).preflight,'admission preflight');
   async function acquire(id,asset,attemptNo){
    ensure(); // One actual launch for one result. Each token can settle once.
    const h=await host.load(id,{generation:g,attemptId:bind.attemptId,attemptNo,signal:controller.signal});
    check(h&&typeof h.release==='function','invalid handle');
    handles.push(h);
    // All validation exceptions, including malformed decoder output, must
    // release this exact acquisition before retry or fallback.
    try{ensure();check(h.id===id,'wrong asset');if(asset.inspect===true)check(inspectModel(h.decoded).ok,'inspection');}
    catch(e){try{await h.release();handles.pop();}catch{throw Error('inspection-cleanup');}throw e;}
    return h;
   }
   for(const a of assets){
    let report=null;for(let i=0;i<=maxRetries;i++){
     let result='failed';try{await acquire(a.id,a,i+1);result='loaded';}catch(e){ensure();if(e.message==='inspection-cleanup')throw e;}
     report=core.report({token:plan.token,generation:g,assetId:a.id,nowMs:host.now(),result});check(report.ok&&!report.replay,'load result');
     if(result==='loaded'){(a.kind==='required'?requiredLoadedIds:optionalLoadedIds).push(a.id);break;}
     if(report.retry){await host.wait(report.retry.delayMs,controller.signal);ensure();check(host.now()>=report.retry.retryAtMs,'early retry');}
     else break;
    }
    if(!requiredLoadedIds.includes(a.id)&&!optionalLoadedIds.includes(a.id)){
     check(a.kind==='optional'&&a.fallbackId,'required or fallback missing');await acquire(a.fallbackId,a,1);fallbackIds.push(a.id);
    }
   }
   const final=core.snapshot();check(final.ready,'load not ready');const admission=decision(final.status,'receipt-'+g);check(admission.admit,'admission readback');ensure();
   // Host owns atomic activation; cancel after this point cannot invalidate a
   // committed swap. No previous handle is released until activation succeeds.
   attempt.committing=true;check(await host.activate({sceneId,generation:g,handles:[...handles],previous:active?.generation??null})===true,'activation failed');
   const old=active;active={sceneId,generation:g,handles};const errors=old?await releaseAll(old.handles):0;if(errors)retained.push(...old.handles);
   return {ok:true,generation:g,phase:final.status,cleanupErrors:errors};
  }catch(e){const errors=await releaseAll(handles);if(errors)retained.push(...handles);return {ok:false,generation:g,reason:e.message,cleanupErrors:errors};}
  finally{core.dispose();pending=null;}
 }
 function cancel(){if(!pending||pending.committing)return false;pending.controller.abort();return true;}
 async function dispose(){if(pending)return false;closed=true;if(active){retained.push(...active.handles);active=null;}return (await releaseAll(retained))===0;}
 return {open,cancel,dispose,state:()=>({generation,active:active?.generation??null,pending:!!pending,cleanupPending:retained.length})};
}
// M04: actual module init/recovery, ordered by the existing #1031 contract.
export async function wireHostModules({core,contract,generation,host,maxAttempts=1}){
 let state=core.createState(core.createContract(contract)),seq=0;check(state.ok,'wiring contract');const handles=new Map(),cleanupErrors=[];
 const event=(type,extra)=>{const r=core.applyEvent(state,{eventId:'event-'+(++seq),type,...extra});check(r.ok,'wiring event:'+r.reason);state=r.state;return r;};
 const token=()=>state.attemptToken;
 async function release(ids){for(const id of ids){const h=handles.get(id);if(h)try{await h.release();handles.delete(id);}catch{cleanupErrors.push(id);}}}
 async function init(ids){for(const id of ids){const m=state.contract.modules.find(x=>x.id===id);let ok=false,durationMs=0,reason='init-failed';
  try{const start=host.now(),h=await host.init(id,{generation,attemptToken:token(),timeoutMs:m.timeoutMs});check(h&&typeof h.release==='function','bad handle');handles.set(id,h);durationMs=Math.max(0,Math.round(host.now()-start));ok=durationMs<=m.timeoutMs;if(!ok){reason='timeout';await release([id]);}}catch{await release([id]);}
  event('module_result',{moduleId:id,generation,attemptToken:token(),ok,durationMs,...(!ok?{reason}:{})});if(state.phase==='failed'||cleanupErrors.length)break;
 }}
 try{
  event('begin_wiring',{generation,headSha:state.contract.headSha,catalogDigest:state.contract.catalogDigest,contractDigest:state.contract.contractDigest,attemptToken:'attempt-1'});
  await init(state.contract.order);
  for(let i=0;i<maxAttempts&&state.phase==='failed'&&!cleanupErrors.length;i++){
   const p=core.recoveryPlan(state);check(p.ok,'recovery plan');await release(p.disposeOrder??p.dispose??[]);if(cleanupErrors.length)break;
   const r=event('request_recovery',{maxAttempts,attemptToken:'attempt-'+(i+2)});await init(state.contract.order.filter(id=>state.modules[id]==='pending'));
  }
  if(!['ready','degraded'].includes(state.phase)||cleanupErrors.length){await release([...handles.keys()].reverse());return {ok:false,state,cleanupErrors};}
  return {ok:true,state,dispose:async()=>{await release([...handles.keys()].reverse());return cleanupErrors.length===0;}};
 }catch(e){await release([...handles.keys()].reverse());return {ok:false,reason:e.message,state,cleanupErrors};}
}
