// Advisory paired-frame diagnostics; not GPU instrumentation or quality control.
export const MODULE_ID='astra_frame_bottleneck_v1';
export const MODULE_VERSION='1.0.2';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
export function createFrameBottleneck({capacity=120,minPairs=30,budgetMs=16.667,dominanceRatio=1.2,minCoverage=.8}={}){
 if(!Number.isSafeInteger(capacity)||capacity<1||capacity>10000||!Number.isSafeInteger(minPairs)||minPairs<1||minPairs>capacity||!Number.isFinite(budgetMs)||budgetMs<=0||!Number.isFinite(dominanceRatio)||dominanceRatio<=1||!Number.isFinite(minCoverage)||minCoverage<=0||minCoverage>1)throw TypeError('configuration');
 const ring=new Array(capacity);let next=0,count=0,last=-1;
 const empty=()=>({cpu:0,gpu:0,mixed:0,'within-budget':0,unknown:0});
 let totals=empty();
 const valid=x=>Number.isFinite(x)&&x>=0;
 function record(sample){
  let frame,cpuMs,gpuMs,disjoint;
  try{
   if(sample===null||typeof sample!=='object')return false;
   const read=(key,fallback)=>{const d=Object.getOwnPropertyDescriptor(sample,key);if(!d)return fallback;if(!Object.hasOwn(d,'value'))throw Error('accessor');return d.value===undefined?fallback:d.value;};
   frame=read('frame',undefined);cpuMs=read('cpuMs',undefined);gpuMs=read('gpuMs',null);disjoint=read('disjoint',false);
  }catch{return false;}
  if(!Number.isSafeInteger(frame)||frame<0||frame<=last||!valid(cpuMs)||typeof disjoint!=='boolean'||(gpuMs!==null&&!valid(gpuMs)))return false;
  // Missing frame IDs invalidate continuity rather than inflate coverage.
  if(last>=0&&frame-last!==1){next=0;count=0;totals=empty();}
  last=frame;
  let kind='unknown';
  if(!disjoint&&gpuMs!==null){
   if(cpuMs<=budgetMs&&gpuMs<=budgetMs)kind='within-budget';
   else if(cpuMs>budgetMs&&cpuMs/gpuMs>=dominanceRatio)kind='cpu';
   else if(gpuMs>budgetMs&&gpuMs/cpuMs>=dominanceRatio)kind='gpu';
   else kind='mixed';
  }
  if(count===capacity)totals[ring[next]]--;
  totals[kind]++;ring[next]=kind;next=(next+1)%capacity;count=Math.min(count+1,capacity);return true;
 }
 function snapshot(){
  // Return a detached copy; constant work independent of ring capacity.
  const counts={...totals};
  const pairs=count-counts.unknown,coverage=count?pairs/count:0;
  let status='unknown';
  if(pairs>=minPairs&&coverage>=minCoverage){
   // Strict majority, otherwise mixed/variable. No inference from missing GPU.
   status=['cpu','gpu','within-budget'].find(k=>counts[k]>pairs/2)??'mixed';
  }
  return {status,count,pairs,coverage,counts,lastFrame:last};
 }
 function reset(){next=0;count=0;last=-1;totals=empty();}
 return Object.freeze({record,snapshot,reset});
}
