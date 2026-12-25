// Trusted policy supplied separately from untrusted measured evidence; not attestation.
export const MODULE_ID='astra_device_qa_policy_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const str=x=>typeof x==='string'&&x.length>0&&x.length<=128;
const num=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const count=x=>Number.isSafeInteger(x)&&x>=0;
function own(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field');return d.value;}
function rows(a){if(!Array.isArray(a))throw Error('array');const n=own(a,'length');if(!count(n)||n<1||n>64)throw Error('length');return Array.from({length:n},(_,i)=>own(a,String(i)));}
function fields(o,keys){return Object.fromEntries(keys.map(k=>[k,own(o,k)]));}
export function createDeviceQaPolicy(policy){
 const p=fields(policy,['id','scenario','device','renderer','minDurationMs','minSamples','minCoverage','metrics']);
 if(![p.id,p.scenario,p.device,p.renderer].every(str)||!num(p.minDurationMs)||p.minDurationMs===0||!count(p.minSamples)||p.minSamples===0||!num(p.minCoverage)||p.minCoverage<=0||p.minCoverage>1)throw Error('policy');
 const manifest=new Map();
 for(const raw of rows(p.metrics)){
  const m=fields(raw,['id','unit','direction','limit','required']);
  if(!str(m.id)||!str(m.unit)||manifest.has(m.id)||!['min','max'].includes(m.direction)||!num(m.limit)||typeof m.required!=='boolean')throw Error('manifest');
  manifest.set(m.id,Object.freeze(m));
 }
 if(![...manifest.values()].some(m=>m.required))throw Error('required');
 return Object.freeze({evaluate(evidence){
  try{
   const e=fields(evidence,['policyId','scenario','device','renderer','source','durationMs','samples','coverage','metrics']);
   if(e.policyId!==p.id||e.scenario!==p.scenario||e.device!==p.device||e.renderer!==p.renderer||!['physical-device','emulated','synthetic','unknown'].includes(e.source)||!num(e.durationMs)||!count(e.samples)||!num(e.coverage)||e.coverage>1)throw Error('identity');
   const seen=new Map();
   for(const raw of rows(e.metrics)){
    const m=fields(raw,['id','unit','value']),rule=manifest.get(m.id);
    if(!rule||seen.has(m.id)||m.unit!==rule.unit||!(m.value===null||num(m.value)))throw Error('metric');
    seen.set(m.id,m.value);
   }
   let failed=0,missing=0,passed=0,optionalMissing=0;
   for(const [id,m] of manifest){
    const v=seen.get(id);
    if(v==null){if(m.required)missing++;else optionalMissing++;}else if(m.direction==='min'?v<m.limit:v>m.limit)failed++;else passed++;
   }
   const status=failed?'fail':missing||e.source!=='physical-device'||e.durationMs<p.minDurationMs||e.samples<p.minSamples||e.coverage<p.minCoverage?'incomplete':'reported-pass';
   return Object.freeze({status,policyId:p.id,source:e.source,failed,missing,passed,optionalMissing,attested:false});
  }catch{return Object.freeze({status:'invalid',policyId:p.id,attested:false});}
 }});
}
