// Advisory completeness only. Trusted host verifies provenance and approval.
export const MODULE_ID='astra_engine_release_evidence_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const categories=Object.freeze(['code','host','device','independent-review','user-approval']);
const str=x=>typeof x==='string'&&x.length>0&&x.length<=256;
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x);
function own(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field');return d.value;}
function list(a){if(!Array.isArray(a))throw Error('list');const n=own(a,'length');if(!Number.isSafeInteger(n)||n<0||n>128)throw Error('length');return Array.from({length:n},(_,i)=>own(a,String(i)));}
export function createEngineReleaseEvidence(manifest){
 const id=own(manifest,'id'),build=own(manifest,'build'),target=own(manifest,'target');
 if(!str(id)||!sha(build)||!str(target))throw Error('manifest identity');
 const rules=new Map(),seen=new Set();
 for(const r of list(own(manifest,'requirements'))){
  const key=own(r,'id'),category=own(r,'category');
  if(!str(key)||rules.has(key)||!categories.includes(category))throw Error('requirement');
  rules.set(key,category);seen.add(category);
 }
 if(categories.some(c=>!seen.has(c)))throw Error('missing mandatory category');
 const result=(status,missing=[],failed=[])=>Object.freeze({status,missing:Object.freeze(missing),failed:Object.freeze(failed),authorized:false,attested:false});
 function evaluate(evidence){
  try{
   if(own(evidence,'manifestId')!==id||own(evidence,'build')!==build||own(evidence,'target')!==target)return result('invalid');
   const observed=new Map();
   for(const e of list(own(evidence,'records'))){
    const key=own(e,'id'),status=own(e,'status'),reference=own(e,'reference');
    if(!rules.has(key)||observed.has(key)||!['pass','fail','unknown'].includes(status)||!(status==='unknown'?reference===null||str(reference):str(reference)))return result('invalid');
    observed.set(key,status);
   }
   const missing=[],failed=[];
   for(const key of rules.keys()){const s=observed.get(key);if(s==='fail')failed.push(key);else if(s!=='pass')missing.push(key);}
   return result(failed.length?'blocked':missing.length?'incomplete':'reported-complete',missing,failed);
  }catch{return result('invalid');}
 }
 return Object.freeze({evaluate});
}
