// Offline/controlled A/B visual profile evaluator, not a runtime actuator.
// Host certifies paired workload, device/context epoch, sample independence,
// warmup, complete timing, visual quality and unchanged gameplay semantics.
// No statistical confidence claim, thermal inference, or actual configuration mutation.
export const MODULE_ID='astra_performance_paired_autotune_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const finite=Number.isFinite,int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
function own(o,k){if(!o||typeof o!=='object')throw new RangeError('invalid data');const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.prototype.hasOwnProperty.call(d,'value'))throw new RangeError('invalid field');return d.value;}
function list(v,max){if(!Array.isArray(v)||v.length>max)throw new RangeError('invalid list');const a=[];for(let i=0;i<v.length;i++)a.push(own(v,String(i)));return a;}
function text(v){if(typeof v!=='string'||v.length<1||v.length>128)throw new RangeError('invalid identifier');return v;}
function num(v,max){if(!finite(v)||v<0||v>max)throw new RangeError('invalid metric');return v;}
const q=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.ceil(a.length*p)-1];
export function evaluateVisualTuning(input){
 const context=text(own(input,'context')),epoch=own(input,'epoch'),baseline=text(own(input,'baseline')),cap=own(input,'cap'),minPairs=own(input,'minPairs'),minGain=own(input,'minGainMs'),maxP95=own(input,'maxP95Ms'),maxBytes=own(input,'maxBytes'),maxError=own(input,'maxVisualError'),maxRegression=own(input,'maxRegressionMs');
 if(!int(epoch,0,Number.MAX_SAFE_INTEGER)||!int(cap,0,100)||!int(minPairs,8,512)||!finite(minGain)||minGain<=0||minGain>10000||!finite(maxP95)||maxP95<=0||maxP95>10000||!int(maxBytes,0,1e12)||!finite(maxError)||maxError<0||maxError>1||!finite(maxRegression)||maxRegression<0||maxRegression>10000)throw new RangeError('invalid guardrails');
 const ids=new Set(),reports=[];
 for(const c of list(own(input,'candidates'),32)){
  const id=text(own(c,'id')),quality=own(c,'quality'),certified=own(c,'certified');
  if(id===baseline||ids.has(id)||!int(quality,0,100)||typeof certified!=='boolean')throw new RangeError('invalid candidate');
  ids.add(id);
  const samples=list(own(c,'pairs'),512),seen=new Set(),base=[],trial=[],delta=[];
  let peakBytes=0,peakError=0,faults=0,invalidContext=false,wins=0;
  for(const s of samples){
   const key=text(own(s,'key')),ctx=text(own(s,'context')),e=own(s,'epoch');
   const a=num(own(s,'baselineMs'),10000),b=num(own(s,'candidateMs'),10000),bytes=own(s,'peakBytes'),error=num(own(s,'visualError'),1),fault=own(s,'fault');
   if(seen.has(key)||!int(e,0,Number.MAX_SAFE_INTEGER)||!int(bytes,0,1e12)||typeof fault!=='boolean')throw new RangeError('invalid pair');
   seen.add(key);if(ctx!==context||e!==epoch)invalidContext=true;
   base.push(a);trial.push(b);delta.push(a-b);if(a>b)wins++;
   peakBytes=Math.max(peakBytes,bytes);peakError=Math.max(peakError,error);if(fault)faults++;
  }
  const n=samples.length,baseP95=n?q(base,.95):null,trialP95=n?q(trial,.95):null,medianGain=n?q(delta,.5):null,worstRegression=n?Math.max(...delta.map(x=>-x)):null;
  const reasons=[];
  if(!certified)reasons.push('uncertified');
  if(quality>cap)reasons.push('cap');
  if(invalidContext)reasons.push('context');
  if(n<minPairs)reasons.push('insufficient-pairs');
  if(faults)reasons.push('fault');
  if(peakBytes>maxBytes)reasons.push('memory');
  if(peakError>maxError)reasons.push('visual-error');
  if(n&&(trialP95>maxP95||trialP95>baseP95))reasons.push('tail-latency');
  if(n&&(medianGain<minGain||wins/n<.75))reasons.push('gain');
  if(n&&worstRegression>maxRegression)reasons.push('regression');
  reports.push(Object.freeze({id,quality,pairs:n,baseP95,trialP95,medianGain,worstRegression,wins,peakBytes,peakError,faults,eligible:reasons.length===0,reasons:Object.freeze(reasons)}));
 }
 reports.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const eligible=reports.filter(r=>r.eligible).sort((a,b)=>b.medianGain-a.medianGain||a.trialP95-b.trialP95||b.quality-a.quality||(a.id<b.id?-1:a.id>b.id?1:0));
 return Object.freeze({recommendation:eligible[0]?.id??baseline,changed:eligible.length>0,context,epoch,reports:Object.freeze(reports)});
}
