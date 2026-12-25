// Forecast from host-certified, completed GPU timing samples, not CPU time.
// Estimates are advisory, not upper bounds or quality-control decisions.
export const MODULE_ID='astra_gpu_workload_prediction_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const finite=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
const id=x=>Number.isSafeInteger(x)&&x>=0;
export function createGpuWorkloadPrediction({alpha=.4,beta=.2,window=32,minSamples=4,budgetMs=16.667,maxMs=10000}={}){
 if(!finite(alpha,0.01,1)||!finite(beta,0,1)||!Number.isSafeInteger(window)||window<4||window>256||!Number.isSafeInteger(minSamples)||minSamples<2||minSamples>window||!finite(maxMs,1,1e6)||!finite(budgetMs,0.001,maxMs))throw new RangeError('configuration');
 let context=null,frame=null,level=null,trend=0,n=0;const errors=[];
 const clamp=x=>Math.max(0,Math.min(maxMs,x));
 function clear(){frame=null;level=null;trend=0;n=0;errors.length=0;}
 function reset(){clear();context=null;}
 function forecast(){if(level===null||n<minSamples)return null;
  const estimate=clamp(level+trend),sorted=errors.slice().sort((a,b)=>a-b);
  const margin=sorted[Math.max(0,Math.ceil(sorted.length*.9)-1)]??0;
  const upperEstimate=clamp(estimate+margin);
  return Object.freeze({context,nextFrame:frame<Number.MAX_SAFE_INTEGER?frame+1:null,estimateMs:estimate,marginMs:margin,upperEstimateMs:upperEstimate,overBudgetRisk:upperEstimate>budgetMs,samples:n});
 }
 function record({context:ctx,frame:step,gpuMs,valid}={}){
  if(!id(ctx)||!id(step)||typeof valid!=='boolean')return false;
  if(context!==null&&ctx<context)return false;
  if(ctx===context&&frame!==null&&step<=frame)return false;
  if(ctx!==context||frame===null||step-frame!==1)clear();
  context=ctx;
  if(!valid||!finite(gpuMs,0,maxMs)){clear();frame=step;return false;}
  if(level===null){level=gpuMs;trend=0;}
  else{
   errors.push(Math.max(0,gpuMs-clamp(level+trend)));if(errors.length>window)errors.shift();
   const old=level;level=clamp(alpha*gpuMs+(1-alpha)*clamp(level+trend));
   trend=beta*(level-old)+(1-beta)*trend;
  }
  n=Math.min(window,n+1);frame=step;return true;
 }
 return Object.freeze({record,forecast,reset,snapshot:()=>Object.freeze({context,frame,samples:n,errorCount:errors.length})});
}
