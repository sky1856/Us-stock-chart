// Cumulative evidence of comparable post-cleanup trend observations, not leak proof.
export const MODULE_ID='astra_device_memory_evidence_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=x=>Number.isSafeInteger(x)&&x>=0;
const str=x=>typeof x==='string'&&x.length>0&&x.length<=128;
export function createDeviceMemoryEvidence({metric,context}={}){
 if(!str(metric)||!str(context))throw TypeError('identity');
 let last=null,known=0,unknown=0,gaps=0,suspect=0,peak=null,firstSuspect=null,lastSuspect=null;
 function record(cycle,metricId,contextId,value,status){
  if(!int(cycle)||metricId!==metric||contextId!==context||(last!==null&&cycle<=last)||!['unknown','warming','watch','no-trend','suspect'].includes(status)||!(value===null||int(value))||(value===null&&status!=='unknown'))return false;
  const gap=last===null?0:cycle-last-1;
  if(!Number.isSafeInteger(known+unknown+gaps+gap+1))return false;
  gaps+=gap;last=cycle;
  if(status==='unknown'||status==='warming')unknown++;else known++;
  if(value!==null)peak=peak===null?value:Math.max(peak,value);
  if(status==='suspect'){suspect++;if(firstSuspect===null)firstSuspect=cycle;lastSuspect=cycle;}
  return true;
 }
 function snapshot(){const total=known+unknown+gaps;return Object.freeze({metric,context,lastCycle:last,known,unknown,gaps,suspect,peak,firstSuspect,lastSuspect,coverage:total?known/total:0,status:suspect?'suspect-observed':unknown||gaps||!known?'incomplete':'no-suspect-observed'});}
 return Object.freeze({record,snapshot});
}
