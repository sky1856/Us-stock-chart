// Opt-in early separation gate for #514 linear sphere / moving capsule CCD.
// Relative endpoints' convex hull contains every centerline point during [0,1].
// A unit direction separating all four endpoints from the radius-expanded
// origin proves no contact in exact arithmetic. Floating padding is heuristic.
// Inconclusive => original #514 call with unchanged tolerance/maxNodes.
// No change to time step, gameplay, contact ordering or unresolved policy.
import {sweepMovingCapsule} from './astra_advanced_ccd_v1.mjs';
export const MODULE_ID='astra_adaptive_ccd_separation_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze(['astra_advanced_ccd_v1'])});
function own(o,k,optional=false){
 if(!o||typeof o!=='object')throw new RangeError('invalid sweep');
 const d=Object.getOwnPropertyDescriptor(o,String(k));
 if(!d){if(optional&&!(k in o))return undefined;throw new RangeError('missing field');}
 if(!Object.prototype.hasOwnProperty.call(d,'value'))throw new RangeError('accessor not supported');
 return d.value;
}
function vec(v){
 if(!Array.isArray(v)||v.length!==3)throw new RangeError('invalid vector');
 const a=[own(v,0),own(v,1),own(v,2)];
 if(!a.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6))throw new RangeError('invalid vector');
 return a;
}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export function adaptiveCapsuleSweep(input){
 const s={};
 for(const k of ['p0','p1','a0','a1','b0','b1'])s[k]=vec(own(input,k));
 s.radius=own(input,'radius');s.tolerance=own(input,'tolerance',true)??1e-5;s.maxNodes=own(input,'maxNodes',true)??4096;
 if(!Number.isFinite(s.radius)||s.radius<0||s.radius>1e6||!Number.isFinite(s.tolerance)||s.tolerance<1e-9||s.tolerance>1||!Number.isSafeInteger(s.maxNodes)||s.maxNodes<1||s.maxNodes>100000)throw new RangeError('invalid sweep settings');
 const r=[sub(s.a0,s.p0),sub(s.a1,s.p1),sub(s.b0,s.p0),sub(s.b1,s.p1)];
 const padding=1e-6+1e-12*Math.max(s.radius,...r.flat().map(Math.abs));
 const axes=[[1,0,0],[0,1,0],[0,0,1],...r,add(add(r[0],r[1]),add(r[2],r[3]))];
 let axesTested=0;
 for(const v of axes){
  const length=Math.hypot(v[0],v[1],v[2]);if(length<1e-12)continue;
  const n=v.map(x=>x/length);let lo=Infinity,hi=-Infinity;
  for(const p of r){const d=dot(n,p);lo=Math.min(lo,d);hi=Math.max(hi,d);}
  axesTested++;
  const separation=Math.max(lo,-hi);
  if(separation>s.radius+padding)return Object.freeze({kind:'clear',mode:'separation',axesTested,separation,padding});
 }
 return Object.freeze({...sweepMovingCapsule(s),mode:'reference',axesTested});
}
