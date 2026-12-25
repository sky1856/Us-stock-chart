// CPU reference: parent-relative unit quaternion [x,y,z,w], twist about local +X.
// This projects orientation only; no angular impulses, inertia, skinning or dynamics.
export const MODULE_ID='astra_ragdoll_joint_limit_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const PI=Math.PI,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
function canonical(q){
 const length=Math.hypot(...q);
 if(!Number.isFinite(length)||length<1e-12)throw new RangeError('invalid quaternion');
 const v=q.map(x=>x/length);
 const sign=[v[3],v[0],v[1],v[2]].find(x=>x!==0)<0?-1:1;
 return v.map(x=>x===0?0:x*sign);
}
function mul(a,b){const [x,y,z,w]=a,[X,Y,Z,W]=b;return [w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z];}
export function limitRagdollJoint({rotation,maxSwing=PI,minTwist=-PI,maxTwist=PI}={}){
 if(!Array.isArray(rotation)||rotation.length!==4||![0,1,2,3].every(i=>Number.isFinite(rotation[i]))||
 ![maxSwing,minTwist,maxTwist].every(Number.isFinite)||maxSwing<0||maxSwing>PI||minTwist<-PI||maxTwist>PI||minTwist>0||maxTwist<0)throw new RangeError('invalid joint');
 const q=canonical(rotation),d=Math.hypot(q[0],q[3]),singular=d<1e-12;
 // At a 180-degree swing the twist is not uniquely identifiable. Choose zero
 // twist deterministically, and report ambiguity rather than claim a unique projection.
 const t=singular?[0,0,0,1]:[q[0]/d,0,0,q[3]/d];
 const s=canonical(mul(q,[-t[0],0,0,t[3]]));
 const swingAngle=2*Math.atan2(Math.hypot(s[1],s[2]),Math.max(0,s[3]));
 const twistAngle=singular?0:2*Math.atan2(t[0],t[3]);
 const sw=clamp(swingAngle,0,maxSwing),tw=clamp(twistAngle,minTwist,maxTwist);
 const axisLen=Math.hypot(s[1],s[2]),k=axisLen>0?Math.sin(sw/2)/axisLen:0;
 const out=canonical(mul([0,s[1]*k,s[2]*k,Math.cos(sw/2)],[Math.sin(tw/2),0,0,Math.cos(tw/2)]));
 return Object.freeze({rotation:Object.freeze(out),swingAngle,twistAngle,appliedSwing:sw,appliedTwist:tw,singular,limited:sw!==swingAngle||tw!==twistAngle});
}
