// Comparable post-cleanup samples for one metric and workload/context per instance.
// Host owns measurement, unit, cleanup boundary and context reset. Suspicion is not proof.
export const MODULE_ID='astra_memory_trend_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export function createMemoryTrend({blockSize=5,minGrowth=1,requiredGrowthBlocks=3}={}){
  if(!integer(blockSize,3,31)||blockSize%2!==1||!integer(minGrowth,1,Number.MAX_SAFE_INTEGER)||!integer(requiredGrowthBlocks,2,10)) throw new RangeError('invalid configuration');
  let samples=[],lastCycle=null,previous=null,streak=0,completed=0,status='warming',delta=null;
  function snapshot(){
    return Object.freeze({status,completedBlocks:completed,pendingSamples:samples.length,median:previous,delta,streak,lastCycle});
  }
  function reset(){
    samples=[];lastCycle=null;previous=null;streak=0;completed=0;status='warming';delta=null;
    return snapshot();
  }
  function record(cycle,value){
    // Reject invalid samples without changing state; missing cycles break comparability.
    if(!integer(cycle,0,Number.MAX_SAFE_INTEGER)||!integer(value,0,Number.MAX_SAFE_INTEGER)||(lastCycle!==null&&cycle<=lastCycle)) return Object.freeze({ok:false,reason:'invalid-or-out-of-order',...snapshot()});
    const gap=lastCycle!==null&&cycle-lastCycle!==1;
    if(gap)reset();
    lastCycle=cycle;samples.push(value);
    if(samples.length===blockSize){
      const median=samples.slice().sort((a,b)=>a-b)[(blockSize-1)/2];
      samples=[];completed=Math.min(Number.MAX_SAFE_INTEGER,completed+1);
      if(previous!==null){
        delta=median-previous;
        streak=delta>=minGrowth?Math.min(requiredGrowthBlocks,streak+1):0;
        status=streak>=requiredGrowthBlocks?'suspect':streak>0?'watch':'no-trend';
      }
      previous=median;
    }
    return Object.freeze({ok:true,gap,...snapshot()});
  }
  return Object.freeze({record,reset,snapshot});
}
