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

// Prepare once per camera/viewport epoch. The host MUST use a fresh unique
// frame token whenever camera/projection changes; a stale token is not proof
// of visibility. CPU reference only. Invalid data always retains the object.
function data(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('data');return d.value;}
function vectorData(v,n){
 if(!Array.isArray(v)||data(v,'length')!==n)throw Error('vector');
 const a=[];for(let i=0;i<n;i++){const x=data(v,String(i));if(!Number.isFinite(x)||Math.abs(x)>1e9)throw Error('component');a.push(x);}
 return a;
}
export function prepareFrustumCuller(planes,frame){
 let prepared=null;
 try{
  if(!Number.isSafeInteger(frame)||frame<0||!Array.isArray(planes)||data(planes,'length')!==6)throw Error('frame/planes');
  const rows=[];
  for(let i=0;i<6;i++){
   const p=vectorData(data(planes,String(i)),4);
   if(Math.hypot(p[0],p[1],p[2])<1e-9)throw Error('plane');
   rows.push(p);
  }
  prepared=rows;
 }catch{/* keep visible */}
 return Object.freeze({valid:prepared!==null,outside(box,currentFrame){
  if(!prepared||currentFrame!==frame)return false;
  try{
   const min=vectorData(data(box,'min'),3),max=vectorData(data(box,'max'),3);
   if(min[0]>max[0]||min[1]>max[1]||min[2]>max[2])return false;
   for(const p of prepared){
    const x=p[0]*(p[0]>=0?max[0]:min[0]),y=p[1]*(p[1]>=0?max[1]:min[1]),z=p[2]*(p[2]>=0?max[2]:min[2]);
    // Same floating-point evaluation order and conservative margin as legacy.
    const s=((p[3]+x)+y)+z;
    const guard=32*Number.EPSILON*(Math.abs(p[3])+((Math.abs(x)+Math.abs(y))+Math.abs(z))+1);
    if(s < -guard)return true;
   }
   return false;
  }catch{return false;}
 }});
}
