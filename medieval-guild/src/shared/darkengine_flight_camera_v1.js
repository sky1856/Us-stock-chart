const finite=Number.isFinite;
const vec=v=>{if(!Array.isArray(v)||v.length!==3||![v[0],v[1],v[2]].every(finite))throw new TypeError('vector');return [...v];};
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,t)=>a.map(x=>x*t);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function unit(v){const n=Math.hypot(...v);if(!finite(n)||n<1e-9)throw new RangeError('basis');return mul(v,1/n);}
const freeze=v=>Object.freeze(v);
export function createCockpitCamera({response=8,chaseDistance=8,chaseHeight=3,cockpitOffset=[0,1.2,-.4]}={}){
 if(![response,chaseDistance,chaseHeight].every(x=>finite(x)&&x>0))throw new RangeError('camera config');
 const seat=vec(cockpitOffset);let mode='chase',blend=0;
 function setMode(next){if(!['cockpit','chase'].includes(next))throw new RangeError('mode');mode=next;}
 function step(dt,{position,forward,up},cast=null){
  if(!finite(dt)||dt<0||dt>.25)throw new RangeError('dt');
  const p=vec(position),f=unit(vec(forward)),right=unit(cross(f,vec(up))),u=unit(cross(right,f));
  const nextBlend=blend+((mode==='cockpit'?1:0)-blend)*(1-Math.exp(-response*dt));
  const b=Math.abs(nextBlend-(mode==='cockpit'?1:0))<1e-5?(mode==='cockpit'?1:0):nextBlend;
  const chase=add(mul(f,-chaseDistance),mul(u,chaseHeight));
  const cockpit=add(add(mul(right,seat[0]),mul(u,seat[1])),mul(f,-seat[2]));
  let offset=add(mul(chase,1-b),mul(cockpit,b)),obstructed=false;
  if(cast!==null){
   if(typeof cast!=='function')throw new TypeError('cast');
   const fraction=cast(freeze([...p]),freeze(add(p,offset)));
   if(fraction!==null){if(!finite(fraction)||fraction<0||fraction>1)throw new RangeError('cast fraction');
    offset=mul(offset,Math.max(0,fraction-.03));obstructed=fraction<1;}
  }
  const eye=add(p,offset),target=add(add(p,mul(f,5+20*b)),mul(u,seat[1]*b));
  blend=b;
  return freeze({mode,blend:b,eye:freeze(eye),target:freeze(target),up:freeze(u),near:Math.max(.025,.15*(1-b)),obstructed});
 }
 return freeze({setMode,step});
}
