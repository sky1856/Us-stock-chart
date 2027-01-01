// Point-mass contact response; host supplies terrain normal and vehicle mass.
export function resolveImpact({velocity,normal,mass,restitution=0,friction=.5}={}){
 const valid=v=>Array.isArray(v)&&v.length===3&&Array.from(v).every(Number.isFinite);
 if(!valid(velocity)||!valid(normal)||!Number.isFinite(mass)||mass<=0||!Number.isFinite(restitution)||restitution<0||restitution>1||!Number.isFinite(friction)||friction<0||friction>1)throw new RangeError('impact');
 const length=Math.hypot(...normal);
 if(!Number.isFinite(length)||length<1e-12)throw new RangeError('normal');
 const n=normal.map(x=>x/length),vn=velocity.reduce((s,x,i)=>s+x*n[i],0);
 if(vn>=0)return Object.freeze({velocity:Object.freeze([...velocity]),impulse:0,energyLost:0});
 const tangent=velocity.map((x,i)=>x-vn*n[i]),speed=Math.hypot(...tangent);
 const change=-(1+restitution)*vn;
 const scale=speed===0?0:Math.max(0,1-friction*change/speed);
 const result=tangent.map((x,i)=>x*scale-restitution*vn*n[i]);
 const impulse=mass*change,energyLost=.5*mass*Math.max(0,Math.hypot(...velocity)**2-Math.hypot(...result)**2);
 if(!valid(result)||!Number.isFinite(impulse)||!Number.isFinite(energyLost))throw new RangeError('impact overflow');
 return Object.freeze({velocity:Object.freeze(result),impulse,energyLost});
}
