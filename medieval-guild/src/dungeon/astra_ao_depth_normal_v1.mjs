// CPU screen-space AO reference. Positions and normals must share view space.
// Radius in view-space units, normals point out of the receiving surface.
// Missing samples contribute no occlusion, not proof of visibility.
// This is a local heuristic, not physically complete hemisphere visibility.
// Apply visibility to indirect diffuse only; do not darken direct lighting twice.
export const MODULE_ID='astra_ao_depth_normal_v1';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const finite=Number.isFinite,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function vec(v){
 if(!Array.isArray(v)||v.length!==3)throw new RangeError('invalid vector');
 const out=[0,0,0];
 for(let i=0;i<3;i++){
  const d=Object.getOwnPropertyDescriptor(v,String(i));
  if(!d||!Object.prototype.hasOwnProperty.call(d,'value')||!finite(d.value)||Math.abs(d.value)>1e9)throw new RangeError('invalid vector');
  out[i]=d.value;
 }
 return out;
}
function unit(v){
 v=vec(v);const n=Math.hypot(v[0],v[1],v[2]);
 if(!finite(n)||n<1e-12)throw new RangeError('invalid normal');
 return [v[0]/n,v[1]/n,v[2]/n];
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function list(v){
 if(!Array.isArray(v)||v.length>256)throw new RangeError('invalid samples');
 const out=[];
 for(let i=0;i<v.length;i++){
  const d=Object.getOwnPropertyDescriptor(v,String(i));
  if(!d||!Object.prototype.hasOwnProperty.call(d,'value'))throw new RangeError('invalid sample slot');
  out.push(d.value);
 }
 return out;
}
export function estimateLocalAO({position,normal,samples,radius=1,bias=.05,strength=1}={}){
 const p=vec(position),n=unit(normal),s=list(samples);
 if(!finite(radius)||radius<=0||radius>1e9||!finite(bias)||bias<0||bias>=1||!finite(strength)||strength<0||strength>4)throw new RangeError('invalid AO settings');
 let sum=0,support=0,contributors=0;
 for(const q of s){
  if(q===null)continue;
  const v=vec(q),d=[v[0]-p[0],v[1]-p[1],v[2]-p[2]],r=Math.hypot(...d);
  if(r<=1e-12||r>=radius)continue;
  support++;
  const cosine=clamp(dot(d,n)/r,-1,1),angular=Math.max(0,(cosine-bias)/(1-bias)),falloff=1-r/radius;
  const contribution=angular*falloff*falloff;
  if(contribution>0)contributors++;
  sum+=contribution;
 }
 const occlusion=clamp(s.length?strength*sum/s.length:0,0,1);
 return Object.freeze({visibility:1-occlusion,occlusion,support,contributors,sampleCount:s.length});
}
// Bilateral filtering only on AO visibility, never on geometry, normals or scene color.
// Center has unit weight. Samples with depth/normal discontinuities are rejected.
// Spatial distances are non-negative in pixels, depths positive linear view distance.
export function filterAO({center,samples,depthSigma=.1,normalMin=.8,spatialSigma=2}={}){
 if(!finite(depthSigma)||depthSigma<=0||!finite(spatialSigma)||spatialSigma<=0||!finite(normalMin)||normalMin<0||normalMin>=1)throw new RangeError('invalid filter settings');
 function read(x){
  if(!x||!finite(x.visibility)||x.visibility<0||x.visibility>1||!finite(x.depth)||x.depth<=0||x.depth>1e9)throw new RangeError('invalid AO sample');
  return {visibility:x.visibility,depth:x.depth,normal:unit(x.normal)};
 }
 const c=read(center),s=list(samples);
 let weighted=c.visibility,weight=1,accepted=0;
 for(const x of s){
  if(x===null)continue;
  const q=read(x);
  if(!finite(x.distance)||x.distance<0||x.distance>1e9)throw new RangeError('invalid distance');
  const z=Math.abs(q.depth-c.depth)/depthSigma,sp=x.distance/spatialSigma,nd=clamp(dot(c.normal,q.normal),-1,1);
  if(z>=3||sp>=3||nd<=normalMin)continue;
  const w=Math.exp(-.5*(z*z+sp*sp))*((nd-normalMin)/(1-normalMin));
  weighted+=q.visibility*w;weight+=w;accepted++;
 }
 return Object.freeze({visibility:clamp(weighted/weight,0,1),accepted,weight});
}
