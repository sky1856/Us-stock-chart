// Linear light-space depth in [1e-12,1e12]; radius and bias in [0,1e12]. Host owns projection and sampling.
const depth=d=>Number.isFinite(d)&&d>=1e-12&&d<=1e12;
const bounded=d=>Number.isFinite(d)&&d>=0&&d<=1e12;
export function shadowPenumbra({receiver,searchDepths,lightRadius,maxRadius,bias=0}){
 if(!depth(receiver)||![lightRadius,maxRadius,bias].every(bounded)||!Array.isArray(searchDepths)||searchDepths.length<1||searchDepths.length>256||!Array.from(searchDepths).every(depth))throw TypeError('invalid shadow input');
 const blockers=searchDepths.filter(d=>receiver-d>bias);
 if(!blockers.length)return {blockers:0,radius:0};
 const mean=blockers.reduce((m,d,i)=>m+(d-m)/(i+1),0);
 const ratio=(receiver-mean)/mean;
 return {blockers:blockers.length,radius:lightRadius===0?0:Math.min(maxRadius,lightRadius*ratio)};
}
export function filterShadow({receiver,depths,bias=0}){
 if(!depth(receiver)||!bounded(bias)||!Array.isArray(depths)||depths.length<1||depths.length>256||!Array.from(depths).every(depth))throw TypeError('invalid filter input');
 return depths.filter(d=>receiver-d<=bias).length/depths.length;
}
