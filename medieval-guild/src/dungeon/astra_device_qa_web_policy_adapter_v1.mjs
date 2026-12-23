import {createDeviceQaPolicy} from './astra_device_qa_policy_v1.mjs';
// Browser import preview only. No caller-provided provenance can elevate it.
export function previewDeviceQaJson(policyJson,evidenceJson){
 const invalid=()=>Object.freeze({status:'invalid',attested:false,authorized:false,preview:true});
 try{
  if(typeof policyJson!=='string'||typeof evidenceJson!=='string'||policyJson.length>262144||evidenceJson.length>262144)return invalid();
  const policy=JSON.parse(policyJson),evidence=JSON.parse(evidenceJson);
  const result=createDeviceQaPolicy(policy).evaluate(evidence);
  if(result.status==='invalid')return invalid();
  return Object.freeze({...result,status:result.status==='reported-pass'?'unverified-preview':result.status,source:'unverified-import',attested:false,authorized:false,preview:true});
 }catch{return invalid();}
}
