// Screen-space prewarming hints only. Never use a missing hint to cull or hide.
// Host supplies conservative bounds on projected translation and extent change.
export const MODULE_ID='astra_predictive_visibility_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const vector=(v,n,min,max)=>Array.isArray(v)&&v.length===n&&Array.from({length:n},(_,i)=>finite(v[i],min,max)).every(Boolean);
const rect=r=>vector(r,4,-1e9,1e9)&&r[0]<=r[2]&&r[1]<=r[3];
const overlap=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
export function planPredictiveVisibility({items,viewport=[0,0,1,1],horizon=2}={}){
 if(!rect(viewport)||!finite(horizon,0,8)||!Array.isArray(items)||items.length>65536)throw new RangeError('configuration');
 const seen=new Set(),visible=[],prewarm=[],noHint=[],unknown=[];
 for(const item of items){
  if(!item||!Number.isSafeInteger(item.id)||item.id<0||seen.has(item.id)||!rect(item.bounds))throw new RangeError('item');
  seen.add(item.id);
  if(overlap(item.bounds,viewport)){visible.push(item.id);continue;}
  // Uncertified motion is not a negative prediction.
  if(item.certified!==true){unknown.push(item.id);continue;}
  if(!vector(item.velocity,2,-1e9,1e9)||!vector(item.errorPerFrame,2,0,1e9))throw new RangeError('motion');
  const [x0,y0,x1,y1]=item.bounds,[vx,vy]=item.velocity,[ex,ey]=item.errorPerFrame;
  const swept=[x0+Math.min(0,(vx-ex)*horizon),y0+Math.min(0,(vy-ey)*horizon),x1+Math.max(0,(vx+ex)*horizon),y1+Math.max(0,(vy+ey)*horizon)];
  (overlap(swept,viewport)?prewarm:noHint).push(item.id);
 }
 const order=a=>Object.freeze(a.sort((x,y)=>x-y));
 return Object.freeze({visible:order(visible),prewarm:order(prewarm),noHint:order(noHint),unknown:order(unknown)});
}
