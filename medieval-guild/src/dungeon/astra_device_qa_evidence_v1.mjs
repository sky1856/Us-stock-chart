// Device QA evidence classification; host assertions are not hardware attestation.
export const MODULE_ID='astra_device_qa_evidence_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
function own(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field');return d.value;}
export function evaluateDeviceEvidence(input){
 try{
  const source=own(input,'source'),duration=own(input,'durationMs'),required=own(input,'requiredMs'),coverage=own(input,'coverage'),minimum=own(input,'minCoverage'),metrics=own(input,'metrics');
  if(!['physical-device','emulated','synthetic','unknown'].includes(source)||!finite(duration)||!finite(required)||required===0||!finite(coverage)||coverage>1||!finite(minimum)||minimum<=0||minimum>1||!Array.isArray(metrics))throw Error('input');
  const n=own(metrics,'length');if(!Number.isSafeInteger(n)||n<1||n>64)throw Error('count');
  const ids=new Set();let failed=0,missing=0,passed=0;
  for(let i=0;i<n;i++){
   const m=own(metrics,String(i)),id=own(m,'id'),value=own(m,'value'),limit=own(m,'limit'),direction=own(m,'direction');
   if(typeof id!=='string'||!id.length||id.length>128||ids.has(id)||!finite(limit)||!['max','min'].includes(direction)||!(value===null||finite(value)))throw Error('metric');
   ids.add(id);if(value===null)missing++;else if(direction==='max'?value>limit:value<limit)failed++;else passed++;
  }
  const status=failed?'fail':source!=='physical-device'||duration<required||coverage<minimum||missing?'incomplete':'reported-pass';
  return Object.freeze({status,source,passed,failed,missing,attested:false});
 }catch{return Object.freeze({status:'invalid',attested:false});}
}
