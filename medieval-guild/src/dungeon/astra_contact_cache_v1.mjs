// Warm-start hint ONLY for an independently re-detected contact. Never skip detection.
// Canonical orientation a<b; generation/revision must change on ID reuse, teleport or
// any material/mass/shape/solver change invalidating impulses. Host owns solver safety.
export const MODULE_ID='astra_contact_cache_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const id=x=>Number.isSafeInteger(x)&&x>=0;
const vec=x=>Array.isArray(x)&&x.length===3&&[0,1,2].every(i=>Number.isFinite(x[i]));
export function createContactCache({capacity=1024,maxPointDrift=.02,minNormalDot=.98,maxImpulse=1000000}={}){
 if(!id(capacity)||capacity<1||capacity>65536||!Number.isFinite(maxPointDrift)||maxPointDrift<0||!Number.isFinite(minNormalDot)||minNormalDot<0||minNormalDot>1||!Number.isFinite(maxImpulse)||maxImpulse<0)throw new RangeError('configuration');
 let frame=null;const cache=new Map();
 function normalize(c){
  if(!c||![c.a,c.b,c.genA,c.genB,c.revA,c.revB,c.feature].every(id)||c.a>=c.b||!vec(c.point)||!vec(c.normal)||!Number.isFinite(c.dt)||c.dt<=0)return null;
  const length=Math.hypot(...c.normal);
  if(Math.abs(length-1)>1e-6)return null;
  return {key:[c.a,c.b,c.genA,c.genB,c.revA,c.revB,c.feature].join(':'),point:c.point.slice(),normal:c.normal.map(x=>x/length),dt:c.dt};
 }
 function begin(step){
  if(!id(step)||(frame!==null&&step<=frame))return false;
  if(frame===null||step-frame!==1)cache.clear();
  else for(const [key,entry] of cache)if(entry.frame!==frame)cache.delete(key);
  frame=step;return true;
 }
 function get(contact){
  if(frame===null)return null;
  const c=normalize(contact);if(!c)return null;
  const e=cache.get(c.key);
  if(!e||e.frame!==frame-1||e.dt!==c.dt)return null;
  const drift=Math.hypot(...c.point.map((x,i)=>x-e.point[i]));
  const dot=c.normal.reduce((sum,x,i)=>sum+x*e.normal[i],0);
  if(drift>maxPointDrift||dot<minNormalDot)return null;
  return e.impulse;
 }
 function put(contact,impulse){
  if(frame===null||!Number.isFinite(impulse)||impulse<0||impulse>maxImpulse)return false;
  const c=normalize(contact);if(!c)return false;
  cache.delete(c.key);
  if(cache.size>=capacity)cache.delete(cache.keys().next().value);
  cache.set(c.key,{...c,frame,impulse});return true;
 }
 function clear(){cache.clear();frame=null;}
 return Object.freeze({begin,get,put,clear,snapshot:()=>Object.freeze({frame,size:cache.size,capacity})});
}
