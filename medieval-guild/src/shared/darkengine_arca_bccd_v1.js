// B01: new nonlinear case, complementary to #502 linear OBB/capsule and
// #514 moving capsule endpoints. Conservative time intervals, not exact TOI.
const F=Number.isFinite,vec=v=>Array.isArray(v)&&v.length===3&&Array.from(v).every(x=>F(x)&&Math.abs(x)<=1e9);
const check=(v,m)=>{if(!v)throw RangeError(m);},sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((r,x,i)=>r+x*b[i],0),norm=a=>Math.hypot(...a);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function rotate(v,axis,theta){const c=Math.cos(theta),s=Math.sin(theta),d=dot(axis,v),q=cross(axis,v);return v.map((x,i)=>x*c+q[i]*s+axis[i]*d*(1-c));}
function path(p,v,a,t){return p.map((x,i)=>x+v[i]*t+.5*a[i]*t*t);}
export function queryNonlinearSphereBox({sphere,box,dt=1,tolerance=1e-4,maxVisits=4096}={}){
 const z=[0,0,0],p=sphere?.center,v=sphere?.velocity??z,a=sphere?.acceleration??z,q=box?.center,w=box?.velocity??z,b=box?.acceleration??z,h=box?.half,axis=box?.axis??[0,1,0],angle=box?.angle??0,omega=box?.angularVelocity??0,r=sphere?.radius;
 check([p,v,a,q,w,b,h,axis].every(vec)&&h.every(x=>x>0)&&F(r)&&r>0&&r<=1e9&&F(dt)&&dt>=0&&dt<=10&&F(tolerance)&&tolerance>0&&tolerance<=1&&Number.isSafeInteger(maxVisits)&&maxVisits>0&&maxVisits<=100000&&F(angle)&&Math.abs(angle)<=1e6&&F(omega)&&Math.abs(omega)<=1e4&&Math.abs(norm(axis)-1)<1e-8,'nonlinear CCD input');
 const relV=sub(v,w),relA=sub(a,b);
 // Distance to a moving rigid set is Lipschitz: relative center speed plus
 // max rotation speed of any box point. Constant acceleration speed bound.
 const speed=t=>norm(relV.map((x,i)=>x+relA[i]*t));
 const angularBound=Math.abs(omega)*norm(h);
 const scale=Math.max(1,norm(p),norm(q),norm(h),r,norm(v)*dt,norm(w)*dt,norm(a)*dt*dt,norm(b)*dt*dt);
 const pad=128*Number.EPSILON*scale+1e-9;
 function gap(t){const delta=sub(path(p,v,a,t),path(q,w,b,t)),local=rotate(delta,axis,-(angle+omega*t));return norm(local.map((x,i)=>Math.max(0,Math.abs(x)-h[i])))-r;}
 const hit0=gap(0);if(hit0<=0)return {status:'initial-overlap',safeTime:0,interval:[0,0],sampleContact:0,visits:1};
 if(dt===0)return {status:hit0>pad?'clear':'possible',safeTime:0,interval:hit0>pad?null:[0,0],sampleContact:null,visits:1};
 let visits=0;const stack=[[0,dt]];
 while(stack.length){const [lo,hi]=stack.pop();if(++visits>maxVisits)return {status:'budget',safeTime:lo,interval:[lo,hi],sampleContact:null,visits:visits-1};
  const mid=lo+(hi-lo)/2,g=gap(mid);
  const L=Math.max(speed(lo),speed(hi))+angularBound;
  if(g>L*(hi-lo)/2+pad)continue;
  if(hi-lo<=tolerance||mid===lo||mid===hi){const contact=[lo,mid,hi].find(t=>gap(t)<=0);return {status:contact===undefined?'possible':'bracketed',safeTime:lo,interval:[lo,hi],sampleContact:contact??null,visits};}
  stack.push([mid,hi],[lo,mid]);
 }
 return {status:'clear',safeTime:dt,interval:null,sampleContact:null,visits};
}
