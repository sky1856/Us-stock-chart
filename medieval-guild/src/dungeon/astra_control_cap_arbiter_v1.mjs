// Advisory intersection of visual quality caps from independent controllers.
// 0 = least optional visual quality; 100 = maximum. Not a safety guarantee or actuator.
export const MODULE_ID='astra_control_cap_arbiter_v1';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const name=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(x);
export function arbitrateVisualCaps({epoch,frame,requested=100,controllers,leases}={}){
 if(!int(epoch)||!int(frame)||!int(requested,0,100)||!Array.isArray(controllers)||controllers.length>128||!Array.isArray(leases)||leases.length>256)throw new RangeError('invalid configuration');
 const expected=new Map(),received=new Map(),duplicates=new Set(),issues=[];
 for(const c of controllers){
  if(!c||!name(c.id)||typeof c.required!=='boolean'||expected.has(c.id))throw new RangeError('invalid controller');
  expected.set(c.id,c.required);
 }
 for(const l of leases){
  if(!l||!name(l.id)||!expected.has(l.id)||!int(l.epoch)||!int(l.startFrame)||!int(l.endFrame)||l.endFrame<l.startFrame||!int(l.cap,0,100)){issues.push('invalid-lease');continue;}
  if(received.has(l.id)){duplicates.add(l.id);issues.push('duplicate:'+l.id);continue;}
  received.set(l.id,l);
 }
 const applied=[],missing=[],ignored=[];
 let cap=requested;
 for(const id of [...expected.keys()].sort()){
  const l=received.get(id);
  if(duplicates.has(id)||!l||l.epoch!==epoch||frame<l.startFrame||frame>l.endFrame){
   (expected.get(id)?missing:ignored).push(id);continue;
  }
  cap=Math.min(cap,l.cap);applied.push(Object.freeze({id,cap:l.cap}));
 }
 const fallback=issues.length>0||missing.length>0;
 return Object.freeze({cap:fallback?0:cap,fallback,applied:Object.freeze(fallback?[]:applied),missing:Object.freeze(missing),ignored:Object.freeze(ignored),issues:Object.freeze(issues.sort())});
}
