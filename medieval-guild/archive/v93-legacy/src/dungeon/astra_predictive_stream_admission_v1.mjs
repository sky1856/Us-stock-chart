// Pure admission hints for host-predicted resource demand; not a loader.
// All times are relative integer milliseconds. Cost/bytes are host estimates,
// including peak staging and decode. Serial conservative planning, no I/O guarantee.
// Required requests are never dropped for budget; host must handle overload.
// Inflight is only a duplicate-request exclusion, not a readiness guarantee.
export const MODULE_ID='astra_predictive_stream_admission_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const integer=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
function own(o,k,optional=false){
 if(!o||typeof o!=='object')throw new RangeError('invalid data record');
 const d=Object.getOwnPropertyDescriptor(o,String(k));
 if(!d){if(optional&&!(k in o))return undefined;throw new RangeError('missing data field');}
 if(!Object.prototype.hasOwnProperty.call(d,'value'))throw new RangeError('accessor field');
 return d.value;
}
function list(a){if(!Array.isArray(a)||a.length>512)throw new RangeError('invalid demand list');const r=[];for(let i=0;i<a.length;i++)r.push(own(a,i));return r;}
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const byDeadline=(a,b)=>a.deadlineMs-b.deadlineMs||cmp(a.key,b.key);
export function planPredictiveStreaming(input){
 const horizon=own(input,'horizonMs'),budget=own(input,'budgetBytes'),minProbability=own(input,'minProbability',true)??0.25;
 if(!integer(horizon,0,1e9)||!integer(budget,0,1e12)||!Number.isFinite(minProbability)||minProbability<0||minProbability>1)throw new RangeError('invalid budget');
 const seen=new Set(),required=[],optional=[],covered=[],deferred=[];
 for(const raw of list(own(input,'demands'))){
  const key=own(raw,'key'),state=own(raw,'state'),mandatory=own(raw,'required'),deadlineMs=own(raw,'deadlineMs'),loadMs=own(raw,'loadMs'),bytes=own(raw,'bytes'),probability=own(raw,'probability');
  if(typeof key!=='string'||key.length<1||key.length>256||seen.has(key)||!['missing','resident','inflight'].includes(state)||typeof mandatory!=='boolean'||!integer(deadlineMs,0,1e9)||!integer(loadMs,1,1e9)||!integer(bytes,0,1e12)||!Number.isFinite(probability)||probability<0||probability>1)throw new RangeError('invalid demand');
  seen.add(key);
  if(state!=='missing'){covered.push({key,state,required:mandatory});continue;}
  const d={key,deadlineMs,loadMs,bytes,probability,required:mandatory};
  if(mandatory)required.push(d);
  else if(probability<minProbability||probability===0)deferred.push({key,reason:'low-confidence'});
  else optional.push(d);
 }
 required.sort(byDeadline);
 let elapsed=0,usedBytes=0,missedRequired=0;
 const mandatoryPlan=required.map(d=>{elapsed+=d.loadMs;usedBytes+=d.bytes;const late=elapsed>d.deadlineMs;if(late)missedRequired++;return Object.freeze({key:d.key,required:true,finishMs:elapsed,late});});
 const requiredOverload=elapsed>horizon||usedBytes>budget||missedRequired>0;
 // Optional ranking uses expected avoided stall per estimated serial load time,
 // i.e. probability; earlier deadline and smaller reservation break ties.
 optional.sort((a,b)=>b.probability-a.probability||a.deadlineMs-b.deadlineMs||a.bytes-b.bytes||cmp(a.key,b.key));
 let selected=[];
 function feasible(items){
  let end=elapsed;
  for(const d of items){end+=d.loadMs;if(end>horizon||end>d.deadlineMs)return false;}
  return true;
 }
 for(const d of optional){
  if(requiredOverload){deferred.push({key:d.key,reason:'required-overload'});continue;}
  if(usedBytes+d.bytes>budget){deferred.push({key:d.key,reason:'memory-budget'});continue;}
  const candidate=selected.concat(d).sort(byDeadline);
  if(!feasible(candidate)){deferred.push({key:d.key,reason:'deadline-or-time'});continue;}
  selected=candidate;usedBytes+=d.bytes;
 }
 const optionalPlan=selected.map(d=>{elapsed+=d.loadMs;return Object.freeze({key:d.key,required:false,finishMs:elapsed,late:false});});
 const freezeSorted=a=>Object.freeze(a.sort((x,y)=>cmp(x.key,y.key)).map(x=>Object.freeze(x)));
 return Object.freeze({requests:Object.freeze(mandatoryPlan.concat(optionalPlan)),covered:freezeSorted(covered),deferred:freezeSorted(deferred),estimatedMs:elapsed,estimatedBytes:usedBytes,requiredOverload,missedRequired});
}
