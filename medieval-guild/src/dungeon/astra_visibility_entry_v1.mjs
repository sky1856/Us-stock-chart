// Advisory interval of overlap for certified linearly translating screen AABBs.
// Time in frames. Unknown/no overlap is never a culling decision.
export const MODULE_ID='astra_visibility_entry_v1';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const vec=(a,n)=>Array.isArray(a)&&a.length===n&&Array.from({length:n},(_,i)=>Number.isFinite(a[i])&&Math.abs(a[i])<=1e9).every(Boolean);
const rect=a=>vec(a,4)&&a[0]<=a[2]&&a[1]<=a[3];
// Data-only records; ordinary objects, not a security sandbox for Proxy objects.
function record(o){if(o===null||typeof o!=='object'||(Object.getPrototypeOf(o)!==Object.prototype&&Object.getPrototypeOf(o)!==null))throw new RangeError('invalid record');return o;}
function own(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d){if(k in o)throw new RangeError('inherited field');return undefined;}if(!Object.hasOwn(d,'value'))throw new RangeError('accessor field');return d.value;}
function snapshot(o,keys){record(o);const out=Object.create(null);for(const k of keys)out[k]=own(o,k);return out;}
function vectorData(a,n){if(!Array.isArray(a)||own(a,'length')!==n)throw new RangeError('invalid vector');const out=[];for(let i=0;i<n;i++){const v=own(a,String(i));if(!Number.isFinite(v))throw new RangeError('invalid vector data');out.push(v);}return out;}
export function visibilityEntry(input={}){
 const {bounds:rawBounds,viewport:rawViewport=[0,0,1,1],horizon=8,certified=false}=snapshot(input,['bounds','viewport','horizon','certified']);
 const bounds=vectorData(rawBounds,4),viewport=vectorData(rawViewport,4);
 if(!rect(bounds)||!rect(viewport)||!Number.isFinite(horizon)||horizon<0||horizon>1024||typeof certified!=='boolean')throw new RangeError('configuration');
 if(!certified)return Object.freeze({status:'unknown',entry:null,exit:null});
 const velocity=vectorData(own(input,'velocity'),2);
 if(!vec(velocity,2))throw new RangeError('velocity');
 let entry=0,exit=horizon;
 for(let i=0;i<2;i++){
  const lo=viewport[i]-bounds[i+2],hi=viewport[i+2]-bounds[i],v=velocity[i];
  if(v===0){if(lo>0||hi<0)return Object.freeze({status:'no-hint',entry:null,exit:null});continue;}
  const a=lo/v,b=hi/v;
  entry=Math.max(entry,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
  if(entry>exit)return Object.freeze({status:'no-hint',entry:null,exit:null});
 }
 return Object.freeze({status:'overlap',entry,exit});
}
