// Bounded delayed GPU timing alignment. Host owns query lifecycle and disjoint detection.
export const MODULE_ID='astra_device_timing_align_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=x=>Number.isSafeInteger(x)&&x>=0;
const ms=x=>Number.isFinite(x)&&x>=0;
export function createDeviceTimingAlign({capacity=120}={}){
 if(!int(capacity)||capacity<1||capacity>4096)throw RangeError('capacity');
 const pending=new Map();let last=-1;
 function register(frame,cpuMs){
  if(!int(frame)||frame<=last||!ms(cpuMs)||pending.size>=capacity)return null;
  const token=Object.freeze({frame});pending.set(frame,{token,cpuMs,gpuMs:null,disjoint:false,ready:false});last=frame;return token;
 }
 function resolve(token,gpuMs,disjoint=false){
  // Identity lookup avoids reading arbitrary token properties.
  if(typeof disjoint!=='boolean'||!(gpuMs===null||ms(gpuMs)))return false;
  for(const p of pending.values())if(p.token===token&&!p.ready){p.gpuMs=disjoint?null:gpuMs;p.disjoint=disjoint;p.ready=true;return true;}
  return false;
 }
 function drainThrough(frame){
  if(!int(frame))return Object.freeze([]);
  const out=[];
  for(const [id,p] of pending){
   if(id>frame)break;
   out.push(Object.freeze({frame:id,cpuMs:p.cpuMs,gpuMs:p.ready?p.gpuMs:null,disjoint:p.disjoint}));pending.delete(id);
  }
  return Object.freeze(out);
 }
 function reset(){pending.clear();last=-1;}
 return Object.freeze({register,resolve,drainThrough,reset,pendingCount:()=>pending.size});
}
