// Reference translational unilateral normal-velocity solver (projected Gauss-Seidel).
// Host supplies verified contacts, unit normals from a to b and target separation speeds.
// No collision detection, angular inertia, friction, position correction or world mutation.
export const MODULE_ID='astra_constraint_solver_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const id=x=>Number.isSafeInteger(x)&&x>=0;
const bounded=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
const vec=(x,max)=>Array.isArray(x)&&x.length===3&&[0,1,2].every(i=>bounded(x[i],-max,max));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export function solveNormalConstraints({bodies,contacts,iterations=24,tolerance=1e-6,maxImpulse=1e6}={}){
 if(!Array.isArray(bodies)||bodies.length>4096||!Array.isArray(contacts)||contacts.length>8192||
    !Number.isSafeInteger(iterations)||iterations<1||iterations>64||!bounded(tolerance,0,1)||!bounded(maxImpulse,0,1e9))throw new RangeError('configuration');
 const map=new Map(),keys=new Set(),rows=[];
 for(const b of bodies){
  if(!b||!id(b.id)||map.has(b.id)||!bounded(b.invMass,0,1e6)||(b.invMass>0&&b.invMass<1e-9)||!vec(b.velocity,1e6))throw new RangeError('invalid body');
  map.set(b.id,{id:b.id,w:b.invMass,v:b.velocity.slice()});
 }
 for(const c of contacts){
  if(!c||!id(c.id)||keys.has(c.id)||!map.has(c.a)||!map.has(c.b)||c.a===c.b||!vec(c.normal,1)||
     !bounded(c.targetSpeed,0,1e6)||!bounded(c.warmImpulse===undefined?0:c.warmImpulse,0,maxImpulse))throw new RangeError('invalid contact');
  const length=Math.hypot(...c.normal);
  if(Math.abs(length-1)>1e-6)throw new RangeError('normal must be unit length');
  keys.add(c.id);
  const a=map.get(c.a),b=map.get(c.b);
  rows.push({id:c.id,a,b,n:c.normal.map(x=>x/length),target:c.targetSpeed,w:a.w+b.w,lambda:0,warm:c.warmImpulse??0});
 }
 rows.sort((a,b)=>a.id-b.id);
 function relative(r){return dot(r.b.v.map((x,i)=>x-r.a.v[i]),r.n);}
 function apply(r,delta){
  for(let i=0;i<3;i++){r.a.v[i]-=r.a.w*delta*r.n[i];r.b.v[i]+=r.b.w*delta*r.n[i];}
 }
 for(const r of rows)if(r.w>0){r.lambda=r.warm;apply(r,r.lambda);}
 function residual(){
  let max=0;
  for(const r of rows){
   const gap=relative(r)-r.target;
   max=Math.max(max,r.lambda>0?Math.abs(gap):Math.max(0,-gap));
  }
  return max;
 }
 let error=residual(),passes=0;
 while(passes<iterations&&error>tolerance){
  for(const r of rows){
   if(r.w===0)continue;
   const next=Math.min(maxImpulse,Math.max(0,r.lambda+(r.target-relative(r))/r.w));
   apply(r,next-r.lambda);r.lambda=next;
  }
  passes++;error=residual();
 }
 const velocities=[...map.values()].sort((a,b)=>a.id-b.id).map(b=>Object.freeze({id:b.id,velocity:Object.freeze(b.v.slice())}));
 const impulses=rows.map(r=>Object.freeze({id:r.id,impulse:r.lambda}));
 if(!Number.isFinite(error)||velocities.some(b=>b.velocity.some(v=>!Number.isFinite(v))))throw new RangeError('non-finite solve');
 return Object.freeze({converged:error<=tolerance,residual:error,iterations:passes,velocities:Object.freeze(velocities),impulses:Object.freeze(impulses)});
}
