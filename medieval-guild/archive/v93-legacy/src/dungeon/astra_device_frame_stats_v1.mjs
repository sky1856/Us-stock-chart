// Rolling contiguous presentation intervals, not CPU or GPU duration.
export const MODULE_ID='astra_device_frame_stats_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
export function createDeviceFrameStats({capacity=600,budgetMs=1000/60}={}){
 if(!Number.isSafeInteger(capacity)||capacity<1||capacity>10000||!Number.isFinite(budgetMs)||budgetMs<=0)throw RangeError('configuration');
 const ring=new Float64Array(capacity);let count=0,next=0,last=null;
 function reset(){count=0;next=0;last=null;}
 function record(frame,ms){
  if(!Number.isSafeInteger(frame)||frame<0||!Number.isFinite(ms)||ms<.001||ms>3600000||(last!==null&&frame<=last))return false;
  if(last!==null&&frame-last!==1)reset();
  ring[next]=ms;next=(next+1)%capacity;count=Math.min(count+1,capacity);last=frame;return true;
 }
 function snapshot(){
  if(!count)return Object.freeze({count:0,lastFrame:null,meanFps:null,low1Fps:null,p95Ms:null,p99Ms:null,maxMs:null,overBudget:0,observedMs:0});
  const a=Array.from(ring.subarray(0,count)).sort((x,y)=>x-y),sum=a.reduce((s,x)=>s+x,0),tail=Math.ceil(count*.01);
  const slow=a.slice(-tail).reduce((s,x)=>s+x,0);
  return Object.freeze({count,lastFrame:last,meanFps:1000*count/sum,low1Fps:1000*tail/slow,p95Ms:a[Math.ceil(count*.95)-1],p99Ms:a[Math.ceil(count*.99)-1],maxMs:a[count-1],overBudget:a.filter(x=>x>budgetMs).length,observedMs:sum});
 }
 return Object.freeze({record,snapshot,reset});
}
