// Cross-check independent capture counters against report; not provenance authentication.
export const MODULE_ID='astra_device_qa_crosscheck_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=x=>Number.isSafeInteger(x)&&x>=0;
const str=x=>typeof x==='string'&&x.length>0&&x.length<=128;
const own=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field');return d.value;};
const rows=a=>{if(!Array.isArray(a))throw Error('array');const n=own(a,'length');if(!int(n)||n<1||n>64)throw Error('length');return Array.from({length:n},(_,i)=>own(a,String(i)));};
const identity=['runId','build','target','policyId'];
const counts=['expected','valid','unknown','invalid','missing','rejected'];
export function createDeviceQaCrosscheck(manifest){
 const keys=identity.map(k=>own(manifest,k));if(!keys.every(str)||!/^[a-f0-9]{40}$/.test(keys[1]))throw Error('identity');
 const metrics=new Map();
 for(const m of rows(own(manifest,'metrics'))){const id=own(m,'id'),expected=own(m,'expected');if(!str(id)||metrics.has(id)||!int(expected)||expected===0)throw Error('metric');metrics.set(id,expected);}
 function parse(input){
  if(identity.some((k,i)=>own(input,k)!==keys[i]))throw Error('identity');
  const map=new Map();
  for(const m of rows(own(input,'metrics'))){
   const id=own(m,'id'),v=counts.map(k=>own(m,k)),coverage=own(m,'coverage');
   if(!metrics.has(id)||map.has(id)||!v.every(int)||v[0]!==metrics.get(id)||v.slice(1,5).reduce((a,b)=>a+b,0)!==v[0]||coverage!==v[1]/v[0])throw Error('counter');
   map.set(id,v);
  }
  if(map.size!==metrics.size)throw Error('missing metric');return map;
 }
 function compare(capture,report){
  try{
   const a=parse(capture),b=parse(report),mismatched=[],incomplete=[];
   for(const id of metrics.keys()){const x=a.get(id),y=b.get(id);if(x.some((v,i)=>v!==y[i]))mismatched.push(id);if(x.slice(2).some(v=>v!==0))incomplete.push(id);}
   return Object.freeze({status:mismatched.length?'mismatch':incomplete.length?'consistent-incomplete':'consistent',mismatched:Object.freeze(mismatched),incomplete:Object.freeze(incomplete),attested:false});
  }catch{return Object.freeze({status:'invalid',attested:false});}
 }
 return Object.freeze({compare});
}
