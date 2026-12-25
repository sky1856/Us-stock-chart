// Advisory exact-build evidence binding; no authenticity or release authorization.
export const MODULE_ID='astra_engine_release_binding_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const str=x=>typeof x==='string'&&x.trim().length>0&&x.length<=256;
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x);
function own(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field');return d.value;}
function list(a){if(!Array.isArray(a))throw Error('list');const n=own(a,'length');if(!Number.isSafeInteger(n)||n<0||n>128)throw Error('length');return Array.from({length:n},(_,i)=>own(a,String(i)));}
export function createEngineReleaseBinding(manifest){
 const build=own(manifest,'build'),id=own(manifest,'id');if(!sha(build)||!str(id))throw Error('identity');
 const rules=new Map(),tuples=new Set();
 for(const r of list(own(manifest,'requirements'))){
  const key=own(r,'id'),target=own(r,'target'),scenario=own(r,'scenario'),source=own(r,'source');
  const tuple=JSON.stringify([target,scenario,source]);
  if(![key,target,scenario,source].every(str)||rules.has(key)||tuples.has(tuple))throw Error('requirement');
  rules.set(key,{target,scenario,source});tuples.add(tuple);
 }
 if(!rules.size)throw Error('empty');
 const result=(status,missing=[],failed=[])=>Object.freeze({status,missing:Object.freeze(missing),failed:Object.freeze(failed),attested:false,authorized:false});
 return Object.freeze({evaluate(input){
  try{
   if(own(input,'build')!==build||own(input,'manifestId')!==id)return result('invalid');
   const seen=new Map(),refs=new Set();
   for(const e of list(own(input,'records'))){
    const key=own(e,'id'),rule=rules.get(key),status=own(e,'status'),ref=own(e,'reference');
    if(!rule||seen.has(key)||own(e,'build')!==build||!['target','scenario','source'].every(k=>own(e,k)===rule[k])||!['pass','fail','unknown'].includes(status))return result('invalid');
    if(status==='unknown'&&ref===null){}else{if(!str(ref)||refs.has(ref))return result('invalid');refs.add(ref);}
    seen.set(key,status);
   }
   const missing=[],failed=[];for(const key of rules.keys()){const s=seen.get(key);if(s==='fail')failed.push(key);else if(s!=='pass')missing.push(key);}
   return result(failed.length?'blocked':missing.length?'incomplete':'reported-complete',missing,failed);
  }catch{return result('invalid');}
 }});
}
