// Linear positive light-space depth; host owns projection and sampling.
export function shadowPenumbra({receiver,searchDepths,lightRadius,maxRadius,bias=0}){
 if(![receiver,lightRadius,maxRadius,bias].every(Number.isFinite)||receiver<=0||lightRadius<0||maxRadius<0||bias<0||!Array.isArray(searchDepths)||searchDepths.length<1||searchDepths.length>256||!Array.from(searchDepths).every(d=>Number.isFinite(d)&&d>0))throw TypeError('invalid shadow input');
 const blockers=searchDepths.filter(d=>receiver-d>bias);
 if(!blockers.length)return {blockers:0,radius:0};
 const mean=blockers.reduce((m,d,i)=>m+(d-m)/(i+1),0);
 const ratio=(receiver-mean)/mean;
 return {blockers:blockers.length,radius:lightRadius===0?0:Math.min(maxRadius,lightRadius*ratio)};
}
export function filterShadow({receiver,depths,bias=0}){
 if(!Number.isFinite(receiver)||receiver<=0||!Number.isFinite(bias)||bias<0||!Array.isArray(depths)||depths.length<1||depths.length>256||!Array.from(depths).every(d=>Number.isFinite(d)&&d>0))throw TypeError('invalid filter input');
 return depths.filter(d=>receiver-d<=bias).length/depths.length;
}
