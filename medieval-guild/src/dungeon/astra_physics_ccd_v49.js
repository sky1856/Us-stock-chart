// ASTRA Physics Core v1.0.1. Reference CCD in metres, normalized frame time [0,1].
// Exact geometric model: sphere on a linear path, rigidly translating fixed-axis
// capsule, static yaw OBB, optional world AABB. Rotating/deforming capsules and
// curved paths require host substeps. Floating-point tolerance is radius-relative.
// Not a zero-allocation or measured realtime implementation.
export const MODULE_ID='astra_physics_ccd_v49';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const MAX=1e6, MIN_RADIUS=1e-6, TIE=1e-9;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const at=(a,d,t)=>[a[0]+d[0]*t,a[1]+d[1]*t,a[2]+d[2]*t];
const scale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
function vec(v,name){
 if(!Array.isArray(v)||v.length!==3||![0,1,2].every(i=>Number.isFinite(v[i])&&Math.abs(v[i])<=MAX))throw new TypeError('invalid '+name);
 return v;
}
function rad(r){if(!Number.isFinite(r)||r<MIN_RADIUS||r>MAX)throw new RangeError('invalid radius');return r;}
function unit(v,fallback=[0,1,0]){const n=Math.hypot(...v);return n>1e-15?scale(v,1/n):fallback.slice();}
function breaks(ts,t){if(Number.isFinite(t)&&t>0&&t<1)ts.push(t);}
function intervals(ts){ts.sort((a,b)=>a-b);return ts.filter((x,i)=>i===0||x!==ts[i-1]);}
// Piecewise affine closest-point residual. Minimize squared distance; bisect
// its descending branch. Use tolerance for acceptance at a tangent/end point,
// but do not inflate the radius for ordinary crossings.
function firstInterval(w,u,lo,hi,r){
 const r2=r*r,limit=r2*(1+32*Number.EPSILON);
 const dist=t=>{const x=w[0]+u[0]*t,y=w[1]+u[1]*t,z=w[2]+u[2]*t;return x*x+y*y+z*z;};
 if(dist(lo)<=limit)return lo;
 const uu=dot(u,u);if(uu===0)return null;
 const mid=clamp(-dot(w,u)/uu,lo,hi),dm=dist(mid);
 if(dm>limit)return null;
 if(dm>=r2)return mid;
 let l=lo,h=mid;
 for(let i=0;i<52;i++){const m=(l+h)*0.5;if(m===l||m===h)break;if(dist(m)<=r2)h=m;else l=m;}
 return h;
}
function hit(t,p0,d,n){return {t,point:at(p0,d,t),normal:n};}
export function sweepTranslatedCapsule(p0,p1,c,projectileRadius){
 vec(p0,'p0');vec(p1,'p1');if(!c)throw new TypeError('capsule');
 const a=vec(c.a,'a'),b=vec(c.b,'b'),delta=vec(c.delta??[0,0,0],'delta');
 const r=rad(c.radius)+rad(projectileRadius),d=sub(p1,p0),v=sub(d,delta),w=sub(p0,a),e=sub(b,a),ee=dot(e,e);
 const s0=ee===0?0:dot(w,e)/ee,sv=ee===0?0:dot(v,e)/ee;
 const ts=[0,1];if(sv!==0){breaks(ts,-s0/sv);breaks(ts,(1-s0)/sv);}
 const cuts=intervals(ts);
 for(let i=0;i<cuts.length-1;i++){
  const lo=cuts[i],hi=cuts[i+1],s=s0+sv*(lo+hi)*0.5;
  let ww=w,uu=v;
  if(s>=1&&ee!==0)ww=sub(w,e);
  else if(s>0&&ee!==0){ww=sub(w,scale(e,s0));uu=sub(v,scale(e,sv));}
  const t=firstInterval(ww,uu,lo,hi,r);
  if(t!==null){
   const rel=at(w,v,t),axis=scale(e,clamp(s0+sv*t,0,1));
   return hit(t,p0,d,unit(sub(rel,axis),unit(scale(v,-1))));
  }
 }
 return null;
}
// Exact rounded box faces, edges and corners, not expanded slab approximation.
export function sweepSphereOBB(p0,p1,box,projectileRadius){
 vec(p0,'p0');vec(p1,'p1');if(!box)throw new TypeError('box');
 const center=vec(box.center,'center'),half=vec(box.half,'half'),yaw=box.yaw??0,r=rad(projectileRadius);
 if(half.some(x=>x<MIN_RADIUS)||!Number.isFinite(yaw))throw new RangeError('invalid box');
 const c=Math.cos(yaw),s=Math.sin(yaw);
 const local=v=>[c*v[0]-s*v[2],v[1],s*v[0]+c*v[2]];
 const world=v=>[c*v[0]+s*v[2],v[1],-s*v[0]+c*v[2]];
 const d=sub(p1,p0),q=local(sub(p0,center)),v=local(d),ts=[0,1];
 for(let j=0;j<3;j++)if(v[j]!==0){breaks(ts,(-half[j]-q[j])/v[j]);breaks(ts,(half[j]-q[j])/v[j]);}
 const cuts=intervals(ts);
 for(let i=0;i<cuts.length-1;i++){
  const lo=cuts[i],hi=cuts[i+1],mid=at(q,v,(lo+hi)*0.5),w=[0,0,0],u=[0,0,0];
  for(let j=0;j<3;j++)if(Math.abs(mid[j])>half[j]){w[j]=q[j]-Math.sign(mid[j])*half[j];u[j]=v[j];}
  const t=firstInterval(w,u,lo,hi,r);
  if(t!==null){
   const pos=at(q,v,t),res=pos.map((x,j)=>x-clamp(x,-half[j],half[j]));
   let n;
   if(dot(res,res)>1e-30)n=unit(res);
   else{let k=0;for(let j=1;j<3;j++)if(half[j]-Math.abs(pos[j])<half[k]-Math.abs(pos[k]))k=j;n=[0,0,0];n[k]=pos[k]<0?-1:1;}
   return hit(t,p0,d,world(n));
  }
 }
 return null;
}
export function sweepWorldBounds(p0,p1,bounds,projectileRadius){
 vec(p0,'p0');vec(p1,'p1');const r=rad(projectileRadius);
 const min=vec(bounds.min,'min'),max=vec(bounds.max,'max'),d=sub(p1,p0);
 let best=null;
 for(let j=0;j<3;j++){
  const lo=min[j]+r,hi=max[j]-r;if(lo>hi)throw new RangeError('world smaller than sphere');
  let t=null,sign=0;
  if(p0[j]<lo){t=0;sign=1;}else if(p0[j]>hi){t=0;sign=-1;}
  else if(d[j]<0&&p1[j]<=lo){t=(lo-p0[j])/d[j];sign=1;}
  else if(d[j]>0&&p1[j]>=hi){t=(hi-p0[j])/d[j];sign=-1;}
  if(t!==null&&(!best||t<best.t)){const n=[0,0,0];n[j]=sign;best=hit(t,p0,d,n);}
 }
 return best;
}
function identity(slot,generation){
 if(!Number.isSafeInteger(slot)||slot<0||!Number.isSafeInteger(generation)||generation<1)throw new TypeError('invalid target identity');
}
export function createTargetGenerations(capacity){
 if(!Number.isSafeInteger(capacity)||capacity<1||capacity>65536)throw new RangeError('capacity');
 const generations=new Float64Array(capacity),active=new Uint8Array(capacity);
 function valid(s){if(!Number.isInteger(s)||s<0||s>=capacity)throw new RangeError('slot');}
 return Object.freeze({
  allocate(slot){valid(slot);if(active[slot])throw new Error('slot active');if(generations[slot]>=Number.MAX_SAFE_INTEGER)throw new Error('generation exhausted');active[slot]=1;return ++generations[slot];},
  remove(slot,generation){valid(slot);if(!active[slot]||generation!==generations[slot])return false;active[slot]=0;return true;},
  isCurrent(slot,generation){valid(slot);return !!active[slot]&&generation===generations[slot];}
 });
}
// One ledger per live projectile; clear when projectile slot reused.
// Older generations are treated as already processed, not valid new targets.
export function createProjectileLedger(){
 const seen=new Map();
 return Object.freeze({
  has(slot,generation){identity(slot,generation);return seen.has(slot)&&generation<=seen.get(slot);},
  record(slot,generation){identity(slot,generation);const old=seen.get(slot);if(old!==undefined&&generation<=old)return false;seen.set(slot,generation);return true;},
  clear(){seen.clear();},size(){return seen.size;}
 });
}
// Query one immutable frame snapshot; ledger is read-only here.
// pierce = additional actors allowed after first contact. Host checks live
// identity and records hit before damage; requery if geometry changes.
export function traceProjectile({p0,p1,radius,targets=[],walls=[],bounds=null,pierce=0,ledger=null}){
 vec(p0,'p0');vec(p1,'p1');rad(radius);
 if(!Array.isArray(targets)||!Array.isArray(walls)||!Number.isSafeInteger(pierce)||pierce<0||pierce>128)throw new TypeError('invalid trace');
 let wall=bounds?sweepWorldBounds(p0,p1,bounds,radius):null;
 if(wall)wall={...wall,kind:'boundary',id:null};
 for(let i=0;i<walls.length;i++){
  const w=walls[i],h=sweepSphereOBB(p0,p1,w,radius);
  if(h&&(!wall||h.t<wall.t))wall={...h,kind:'wall',id:w.id??i};
 }
 // Keep only the earliest pierce+1 contacts in a bounded max heap.
 // All targets are still validated and swept; no change to geometric CCD.
 const actors=[],slots=new Set(),limit=pierce+1;
 const compare=(a,b)=>a.t-b.t||a.slot-b.slot||a.generation-b.generation;
 function retain(h){
  if(actors.length<limit){
   let i=actors.length;actors.push(h);
   while(i>0){const p=(i-1)>>1;if(compare(actors[p],h)>=0)break;actors[i]=actors[p];i=p;}
   actors[i]=h;return;
  }
  if(compare(h,actors[0])>=0)return;
  let i=0;
  for(;;){
   const l=i*2+1;if(l>=actors.length)break;
   const r=l+1,k=r<actors.length&&compare(actors[r],actors[l])>0?r:l;
   if(compare(h,actors[k])>=0)break;actors[i]=actors[k];i=k;
  }
  actors[i]=h;
 }
 for(const c of targets){
  identity(c.slot,c.generation);if(slots.has(c.slot))throw new Error('duplicate live target slot');slots.add(c.slot);
  if(ledger&&ledger.has(c.slot,c.generation))continue;
  const h=sweepTranslatedCapsule(p0,p1,c,radius);
  if(h&&(!wall||h.t<wall.t-TIE))retain({...h,kind:'actor',slot:c.slot,generation:c.generation});
 }
 const hits=actors.sort(compare);
 if(hits.length>pierce)return {hits,stop:hits[hits.length-1],remainingPierce:0};
 if(wall)return {hits,stop:wall,remainingPierce:pierce-hits.length};
 return {hits,stop:null,remainingPierce:pierce-hits.length};
}
