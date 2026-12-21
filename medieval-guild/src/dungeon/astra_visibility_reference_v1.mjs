// CPU reference. Plane inside is n dot p + d >= 0.
// Uncertain/invalid inputs retain visibility. Host certifies occluder coverage and same-frame depth.
const vec=(v,n)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(x=>Number.isFinite(x)&&Math.abs(x)<=1e9);
export function outsideFrustum(box,planes){
 if(!box||!vec(box.min,3)||!vec(box.max,3)||box.min.some((v,i)=>v>box.max[i])||!Array.isArray(planes)||planes.length!==6||!Array.from(planes).every(p=>vec(p,4)&&Math.hypot(...p.slice(0,3))>=1e-9))return false;
 return planes.some(p=>{
 const terms=p.slice(0,3).map((v,i)=>v*(v>=0?box.max[i]:box.min[i]));
 const s=terms.reduce((a,b)=>a+b,p[3]);
 const guard=32*Number.EPSILON*(Math.abs(p[3])+terms.reduce((a,b)=>a+Math.abs(b),0)+1);
 return s < -guard;
 });
}
const rect=r=>r&&vec(r.min,2)&&vec(r.max,2)&&r.min.every((v,i)=>v>=0&&v<r.max[i]&&r.max[i]<=1);
export function certifiedOccluded(target,occluder,frame){
 if(!Number.isSafeInteger(frame)||frame<0||!rect(target)||!rect(occluder)||target.frame!==frame||occluder.frame!==frame||occluder.certifiedOpaque!==true||!Number.isFinite(target.near)||!Number.isFinite(occluder.far)||target.near<=0||occluder.far<=0)return false;
 const margin=1e-7;
 return target.min.every((v,i)=>v>occluder.min[i]+margin&&target.max[i]<occluder.max[i]-margin)&&target.near-occluder.far>margin*Math.max(1,target.near,occluder.far);
}
