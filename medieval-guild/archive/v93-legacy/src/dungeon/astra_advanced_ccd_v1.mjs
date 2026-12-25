// Conservative interval CCD: linearly moving sphere and independently moving capsule endpoints.
// Returns a possible contact interval, never claims an exact TOI. Unresolved intervals must block or refine.
export function sweepMovingCapsule({p0,p1,a0,a1,b0,b1,radius,tolerance=1e-5,maxNodes=4096}){
  const valid=v=>Array.isArray(v)&&v.length===3&&[0,1,2].every(i=>Object.hasOwn(v,i)&&Number.isFinite(v[i])&&Math.abs(v[i])<=1e6);
  if(![p0,p1,a0,a1,b0,b1].every(valid)||!Number.isFinite(radius)||radius<0||radius>1e6||!Number.isFinite(tolerance)||tolerance<1e-9||tolerance>1||!Number.isSafeInteger(maxNodes)||maxNodes<1||maxNodes>100000)throw new TypeError('invalid sweep');
  const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),norm=a=>Math.hypot(...a);
  const lerp=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
  const va=sub(sub(a1,a0),sub(p1,p0)),vb=sub(sub(b1,b0),sub(p1,p0));
  const speed=Math.max(norm(va),norm(vb));
  const pad=1e-8;
  function distance(t){
    const p=lerp(p0,p1,t),a=sub(lerp(a0,a1,t),p),b=sub(lerp(b0,b1,t),p),d=sub(b,a),dd=dot(d,d);
    const u=dd===0?0:Math.max(0,Math.min(1,-dot(a,d)/dd));
    return norm(a.map((x,i)=>x+u*d[i]));
  }
  if(distance(0)<=radius+pad)return {kind:'possible',lo:0,hi:0};
  const stack=[[0,1]];let nodes=0;
  while(stack.length){
    const [lo,hi]=stack.pop();
    if(nodes++>=maxNodes)return {kind:'budget',lo,hi:1};
    const mid=(lo+hi)/2;
    if(distance(mid)-speed*(hi-lo)/2>radius+pad)continue;
    if(hi-lo<=tolerance)return {kind:'possible',lo,hi};
    stack.push([mid,hi],[lo,mid]);
  }
  return {kind:'clear'};
}
