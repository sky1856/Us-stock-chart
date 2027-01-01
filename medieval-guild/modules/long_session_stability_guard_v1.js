export const MODULE_ID='long_session_stability_guard_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const MAX=512;
function bad(r){return{ok:false,reason:r,verified:false,applied:false};}
function isObj(v){return v&&typeof v==='object'&&!Array.isArray(v);}
function safeKeys(o){try{return Reflect.ownKeys(o);}catch{return null;}}
function get(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!('value'in d))throw 0;return d.value;}
function snapArr(a){if(!Array.isArray(a))throw 0;const ks=safeKeys(a);if(!ks)throw 0;const len=get(a,'length');if(!Number.isSafeInteger(len)||len<0||len>MAX)throw 0;for(const k of ks){if(k==='length')continue;if(typeof k!=='string'||!/^(0|[1-9]\d*)$/.test(k)||+k>=len)throw 0;}const out=[];for(let i=0;i<len;i++){if(!Object.prototype.hasOwnProperty.call(a,i))throw 0;out.push(get(a,String(i)));}return out;}
function num(v,min,max){return typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;}
function digest(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16).padStart(8,'0');}
export function evaluateLongSession(input){
 try{
  if(!isObj(input))return bad('input_invalid');
  const samples=snapArr(get(input,'samples'));
  if(samples.length<2)return bad('samples_insufficient');
  const budget=isObj(get(input,'budget'))?get(input,'budget'):{};
  const opt=(k)=>{const d=Object.getOwnPropertyDescriptor(budget,k);if(!d)return undefined;if(!('value'in d))throw 0;return d.value;};
  const frameP95Max=num(opt('frameP95MaxMs'),1,1000)?opt('frameP95MaxMs'):33;
  const memGrowthMax=num(opt('memoryGrowthMaxPct'),0,1000)?opt('memoryGrowthMaxPct'):25;
  const resGrowthMax=num(opt('resourceGrowthMax'),0,100000)?opt('resourceGrowthMax'):64;
  let prevT=-1;const frames=[];let firstMem=null,lastMem=null,firstRes=null,lastRes=null,maxMem=0;
  for(const s of samples){
   if(!isObj(s))return bad('sample_invalid');
   const t=get(s,'tMs'),f=get(s,'frameMs'),m=get(s,'memoryMb'),r=get(s,'resources');
   if(!num(t,0,1e12)||t<=prevT||!num(f,0,10000)||!num(m,0,1e6)||!Number.isSafeInteger(r)||r<0||r>1e7)return bad('sample_invalid');
   prevT=t;frames.push(f);if(firstMem===null){firstMem=m;firstRes=r;}lastMem=m;lastRes=r;maxMem=Math.max(maxMem,m);
  }
  const sorted=[...frames].sort((a,b)=>a-b);
  const p95=sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*0.95)-1)];
  const memGrowthPct=firstMem>0?((lastMem-firstMem)/firstMem)*100:0;
  const resGrowth=lastRes-firstRes;
  const issues=[];
  if(p95>frameP95Max)issues.push('frame_p95_over_budget');
  if(memGrowthPct>memGrowthMax)issues.push('memory_growth_over_budget');
  if(resGrowth>resGrowthMax)issues.push('resource_growth_over_budget');
  const durationMs=prevT-get(samples[0],'tMs');
  const verdict=issues.length===0?'stable':(issues.length>=2?'leak_suspected':'degraded');
  const plan=verdict==='stable'?[]:['snapshot_evidence','dispose_optional_modules','recheck_readback'];
  const core={samples:samples.length,durationMs,frameP95Ms:p95,memoryGrowthPct:Math.round(memGrowthPct*100)/100,resourceGrowth:resGrowth,maxMemoryMb:maxMem,verdict,issues};
  return{ok:true,...core,recoveryPlan:plan,digest:digest(JSON.stringify(core)),verified:false,applied:false};
 }catch{return bad('hostile_input');}
}
export default evaluateLongSession;
