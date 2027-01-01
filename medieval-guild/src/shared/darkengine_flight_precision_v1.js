const vec=v=>{if(!Array.isArray(v)||v.length!==3||!Array.from(v).every(Number.isFinite))throw new RangeError('vector');return [...v];};
export function relativePosition(position,origin){
 const p=vec(position),o=vec(origin),d=p.map((n,i)=>n-o[i]);
 return Object.freeze(vec(d));
}
export function gravityAt(position,mu){
 const p=vec(position),r=Math.hypot(...p);
 if(!Number.isFinite(mu)||mu<0||!Number.isFinite(r)||r<=0)throw new RangeError('gravity');
 const magnitude=mu/r/r;
 return Object.freeze(vec(p.map(n=>-n/r*magnitude)));
}
export function circularOrbitSpeed(radius,mu){
 if(!Number.isFinite(radius)||radius<=0||!Number.isFinite(mu)||mu<0)throw new RangeError('orbit');
 const speed=Math.sqrt(mu/radius);
 if(!Number.isFinite(speed))throw new RangeError('orbit overflow');
 return speed;
}
