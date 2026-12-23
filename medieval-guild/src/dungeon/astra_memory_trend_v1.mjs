// Comparable post-cleanup samples for one metric and workload/context per instance.
// Host owns measurement, unit, cleanup boundary and context reset. Suspicion is not proof.
export const MODULE_ID='astra_memory_trend_v1';
export const MODULE_VERSION='1.2.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export function createMemoryTrend({blockSize=5,minGrowth=1,requiredGrowthBlocks=3,window=null}={}){
  if(!integer(blockSize,3,31)||blockSize%2!==1||!integer(minGrowth,1,Number.MAX_SAFE_INTEGER)||!integer(requiredGrowthBlocks,2,10)) throw new RangeError('invalid configuration');
  // Optional secondary advisory: sustained nondecreasing medians, multiple
  // rises and net growth. Thresholds in host metric units; not leak proof.
  let config=null;
  if(window!==null){
    const {blockCount,minNetGrowth,minRises,maxDrawdown}=window;
    if(!integer(blockCount,3,32)||!integer(minNetGrowth,1,Number.MAX_SAFE_INTEGER)||!integer(minRises,2,blockCount-1))throw new RangeError('invalid window configuration');
    // Opt-in bounded peak-to-trough decline, in the same host metric units.
    // Undefined preserves the strict nondecreasing policy and legacy shape.
    if(maxDrawdown!==undefined&&!integer(maxDrawdown,0,Number.MAX_SAFE_INTEGER))throw new RangeError('invalid maxDrawdown');
    config=Object.freeze({blockCount,minNetGrowth,minRises,maxDrawdown});
  }
  let medians=[];
  function windowSnapshot(){
    const n=medians.length;
    let rises=0,declines=0,peak=medians[0]??0,drawdown=0;
    for(let i=1;i<n;i++){
      if(medians[i]>medians[i-1])rises++;
      else if(medians[i]<medians[i-1])declines++;
      if(config.maxDrawdown!==undefined){peak=Math.max(peak,medians[i]);drawdown=Math.max(drawdown,peak-medians[i]);}
    }
    const netGrowth=n>1?medians[n-1]-medians[0]:null;
    const bounded=config.maxDrawdown===undefined?declines===0:drawdown<=config.maxDrawdown;
    const status=n<config.blockCount?'warming':bounded&&rises>=config.minRises&&netGrowth>=config.minNetGrowth?'suspect':'no-trend';
    return Object.freeze({status,blocks:n,rises,declines,netGrowth,...(config.maxDrawdown===undefined?{}:{maxObservedDrawdown:drawdown})});
  }
  let samples=[],lastCycle=null,previous=null,streak=0,completed=0,status='warming',delta=null;
  function snapshot(){
    return Object.freeze({status,completedBlocks:completed,pendingSamples:samples.length,median:previous,delta,streak,lastCycle,...(config?{window:windowSnapshot()}: {})});
  }
  function reset(){
    medians=[];samples=[];lastCycle=null;previous=null;streak=0;completed=0;status='warming';delta=null;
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
      if(config){medians.push(median);if(medians.length>config.blockCount)medians.shift();}
    }
    return Object.freeze({ok:true,gap,...snapshot()});
  }
  return Object.freeze({record,reset,snapshot});
}
