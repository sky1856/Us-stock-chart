// Explicit host-observed incident timing, not recovery control or readiness proof.
export const MODULE_ID='astra_recovery_latency_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=x=>Number.isSafeInteger(x)&&x>=0;
export function createRecoveryLatency({capacity=64}={}){
 if(!int(capacity)||capacity<1||capacity>4096)throw RangeError('capacity');
 const active=new Map();let last=-1,epoch=0,completed=0,interrupted=0,maxMs=0,lastMs=null;
 const inc=x=>Math.min(Number.MAX_SAFE_INTEGER,x+1);
 const valid=(id,t,e)=>typeof id==='string'&&id.length>0&&id.length<=128&&int(t)&&t>=last&&e===epoch;
 function begin(id,t,e){
  if(!valid(id,t,e)||active.has(id)||active.size>=capacity)return false;
  active.set(id,t);last=t;return true;
 }
 function end(id,t,e){
  if(!valid(id,t,e)||!active.has(id))return false;
  const ms=t-active.get(id);active.delete(id);last=t;completed=inc(completed);lastMs=ms;maxMs=Math.max(maxMs,ms);return true;
 }
 function interrupt(t,e){
  if(!int(t)||t<last||e!==epoch||epoch===Number.MAX_SAFE_INTEGER)return false;
  interrupted=Math.min(Number.MAX_SAFE_INTEGER,interrupted+active.size);active.clear();last=t;epoch++;return true;
 }
 function snapshot(){return Object.freeze({epoch,lastTimeMs:last,active:active.size,completed,interrupted,maxMs,lastMs});}
 return Object.freeze({begin,end,interrupt,snapshot});
}
