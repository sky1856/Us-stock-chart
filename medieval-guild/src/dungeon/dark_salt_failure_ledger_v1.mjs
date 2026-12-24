// Advisory failure trace and repair-candidate gate. No code edits, retries or release authority.
import {createEngineReleaseBinding} from './astra_engine_release_binding_v1.mjs';
export const MODULE_ID='dark_salt_failure_ledger_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze(['astra_engine_release_binding_v1'])});
const sha=v=>typeof v==='string'&&/^[0-9a-f]{40}$/.test(v);
const id=v=>typeof v==='string'&&/^[a-z][a-z0-9_]{1,63}$/.test(v);
const ver=v=>typeof v==='string'&&v.length<=32&&/^[0-9]+\.[0-9]+\.[0-9]+$/.test(v);
const str=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
const digest=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const identityFields=Object.freeze(['failureKey','build','moduleId','version','artifactSha256','attemptId','fixReference']);
function matchesIdentity(o,expected){try{return identityFields.every(k=>own(o,k)===expected[k]);}catch{return false;}}
const own=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field:'+k);return d.value;};
function list(a,max){if(!Array.isArray(a))throw Error('list');const n=own(a,'length');if(!Number.isSafeInteger(n)||n<0||n>max)throw Error('size');return Array.from({length:n},(_,i)=>own(a,String(i)));}
const optional=(o,k)=>Object.hasOwn(o,k)?own(o,k):undefined;
const hostStages=new Set(['host-busy','host-reconciliation','execution-hold','wave-inventory']);
const stageInfo=Object.freeze({
 preflight:['inventory-preflight','CHOCO'],precommit:['inventory-precommit','CHOCO'],
 begin:['host-initialization','CHOCO'],stage:['host-application','CHOCO'],verify:['regression-failed','ASTRA'],commit:['commit-not-confirmed','CHOCO'],confirm:['inventory-mismatch','CHOCO'],'wave-aborted':['peer-failure','ASTRA'],'wave-inventory':['shared-inventory-mismatch','CHOCO']
});
export function createFailureLedger({maxFailures=256}={}){
 if(!Number.isSafeInteger(maxFailures)||maxFailures<1||maxFailures>4096)throw Error('capacity');
 const entries=new Map(),incidents=new Map(),cleanupHolds=new Set(),hostHolds=new Set();let capacityHold=false;
 const scopeKey=r=>JSON.stringify([r.build,r.manifestId]);
 // Reports lack a trusted workspace/session ID. Conservatively retain cleanup
 // holds across stages/versions for the same original build/manifest/module.
 // No local API can clear this hold or authorize an actual retry.
 const cleanupKey=r=>JSON.stringify([r.build,r.manifestId,r.moduleId]);
 const rowResult=(status,extra={})=>Object.freeze({status,...extra,authorized:false,attested:false,productionApplied:false});
 function ingest(report){
  try{
   const build=own(report,'build'),manifestId=own(report,'manifestId');
   if(!sha(build)||!id(manifestId)||own(report,'scope')!=='isolated'||own(report,'authorized')!==false||own(report,'productionApplied')!==false)throw Error('report identity');
   const seen=new Set(),incoming=new Map(),incomingIncidents=new Map();
   const incident=optional(report,'incident'),terminal=optional(report,'status');
   if(incident!==undefined&&incident!==null){
    const stage=own(incident,'stage'),reason=own(incident,'reason');
    if(!hostStages.has(stage)||!str(reason,180)||own(incident,'scope')!=='host'||own(incident,'repairEligible')!==false||!['execution-hold','replan-required','cleanup-hold'].includes(terminal))throw Error('incident identity');
    const key=JSON.stringify([build,manifestId,stage,reason]);
    if(!incidents.has(key))incomingIncidents.set(key,Object.freeze({key,build,manifestId,stage,reason,scope:'host',repairEligible:false,state:stage==='host-busy'?'busy-hold':'host-review-hold'}));
   }else if(terminal==='execution-hold')throw Error('missing host incident');
   for(const r of list(own(report,'rows'),256)){
    const moduleId=own(r,'id'),version=own(r,'version'),status=own(r,'status');
    if(!id(moduleId)||!ver(version)||seen.has(moduleId))throw Error('row identity');seen.add(moduleId);
    if(!['candidate','already-applied','not-requested','hold','applied-isolated','failed-rolled-back','failed-quarantined'].includes(status))throw Error('row status');
    const f=optional(r,'failure');
    if(!status.startsWith('failed-')&&f==null)continue;
    if(!status.startsWith('failed-')&&status!=='hold')throw Error('unexpected failure');
    const stage=own(f,'stage'),rawReason=own(f,'reason'),rollbackOk=own(f,'rollbackOk');
    if(typeof rawReason!=='string'||rawReason.length>180)throw Error('failure reason');
    const reason=rawReason.trim()?rawReason:'empty exception';
    if(status==='hold'&&stage!=='preflight')throw Error('unexpected hold failure');
    if(!Object.hasOwn(stageInfo,stage)||!str(reason,180)||rollbackOk!==(status==='failed-rolled-back')||own(f,'key')!==build+':'+moduleId+':'+version+':'+stage)throw Error('failure identity');
    const rollbackAck=optional(f,'rollbackAck'),rollbackError=optional(f,'rollbackError'),inventoryRestored=optional(f,'inventoryRestored');
    const hasReceipt=[rollbackAck,rollbackError,inventoryRestored].some(v=>v!==undefined);
    if(hasReceipt&&(![true,false,null].includes(rollbackAck)||!(rollbackError===null||str(rollbackError,180))||typeof inventoryRestored!=='boolean'||(rollbackAck===true)!==(rollbackError===null)||(rollbackOk&&(rollbackAck!==true||!inventoryRestored))))throw Error('rollback receipt');
    const key=JSON.stringify([build,manifestId,moduleId,version,stage,reason,rollbackOk,...(hasReceipt?[rollbackAck,rollbackError,inventoryRestored]:[])]);
    if(entries.has(key))continue;
    const [category,owner]=stageInfo[stage];
    incoming.set(key,Object.freeze({key,build,manifestId,moduleId,version,stage,reason,rollbackOk,...(hasReceipt?{rollbackAck,rollbackError,inventoryRestored}:{}),category,owner:rollbackOk?owner:'CHOCO',rootCause:'unconfirmed',state:rollbackOk?(stage==='wave-aborted'?'replan-hold':['wave-inventory','preflight','precommit'].includes(stage)?'host-review-hold':'needs-repair'):'cleanup-hold'}));
   }
   if(incoming.size+incomingIncidents.size>maxFailures-entries.size-incidents.size){capacityHold=true;return rowResult('capacity-hold',{added:0,incidentsAdded:0});}
   for(const [key,r] of incoming){entries.set(key,r);if(!r.rollbackOk)cleanupHolds.add(cleanupKey(r));}
   for(const [key,r] of incomingIncidents){incidents.set(key,r);if(r.stage!=='host-busy')hostHolds.add(scopeKey(r));}
   return rowResult('recorded',{added:incoming.size,total:entries.size,incidentsAdded:incomingIncidents.size,incidentTotal:incidents.size});
  }catch{return rowResult('invalid',{added:0});}
 }
 function reviewRepair(key,repair){
  const issue=entries.get(key);
  if(!issue)return rowResult('unknown-failure');
  // Quarantine requires external cleanup; this ledger cannot assert cleanup.
  if(!issue.rollbackOk||cleanupHolds.has(cleanupKey(issue)))return rowResult('cleanup-hold');
  if(capacityHold)return rowResult('capacity-hold');
  if(hostHolds.has(scopeKey(issue)))return rowResult('host-review-hold');
  if(issue.stage==='wave-aborted')return rowResult('replan-hold');
  if(['wave-inventory','preflight','precommit'].includes(issue.stage))return rowResult('host-review-hold');
  try{
   const build=own(repair,'build'),moduleId=own(repair,'moduleId'),version=own(repair,'version'),reference=own(repair,'fixReference');
   const artifactSha256=own(repair,'artifactSha256'),attemptId=own(repair,'attemptId');
   if(!sha(build)||build===issue.build||moduleId!==issue.moduleId||!ver(version)||!str(reference,256)||!digest(artifactSha256)||!str(attemptId,128))throw Error('repair identity');
   const expected={failureKey:issue.key,build,moduleId,version,artifactSha256,attemptId,fixReference:reference};
   const binding=createEngineReleaseBinding({build,id:moduleId,requirements:[
    {id:'reproduction',target:'isolated',scenario:'original-fault-reproduced',source:'qa'},
    {id:'regression',target:'isolated',scenario:'repair-regression',source:'qa'},
    {id:'rollback',target:'isolated',scenario:'repair-rollback',source:'qa'}
   ]});
   const evidence=own(repair,'evidence');
   // Bind both the envelope and each record to the exact repair and original fault.
   // These are reported identities, not cryptographic attestations of execution.
   if(!matchesIdentity(evidence,expected))return rowResult('evidence-hold',{evidenceStatus:'identity-mismatch'});
   const records=list(own(evidence,'records'),128);
   if(!records.every(r=>matchesIdentity(r,expected)))return rowResult('evidence-hold',{evidenceStatus:'identity-mismatch'});
   const verdict=binding.evaluate(evidence);
   return rowResult(verdict.status==='reported-complete'?'retest-candidate':'evidence-hold',{build,moduleId,version,fixReference:reference,artifactSha256,attemptId,failureKey:issue.key,evidenceStatus:verdict.status,missing:verdict.missing,failed:verdict.failed});
  }catch{return rowResult('invalid-repair');}
 }
 return Object.freeze({ingest,reviewRepair,inspect:()=>Object.freeze([...entries.values()]),inspectIncidents:()=>Object.freeze([...incidents.values()]),diagnostics:()=>Object.freeze({capacityHold,failures:entries.size,incidents:incidents.size,authorized:false})});
}
