// Opt-in CPU host adapter for #547. Parent-local +X, radians, [x,y,z,w].
// Keep state per joint; reset on teleport, bind-pose or joint identity changes.
// No dynamics or global continuity guarantee: threshold exit is a hard handoff.
import {limitRagdollJoint} from './astra_ragdoll_joint_limit_v1.mjs';
export const MODULE_ID='astra_ragdoll_twist_continuity_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze(['astra_ragdoll_joint_limit_v1'])});
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const neg=q=>q.map(v=>-v);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function unit(q){
 if(!Array.isArray(q)||q.length!==4||!q.every(Number.isFinite))throw new RangeError('invalid rotation');
 const n=Math.hypot(...q);
 if(!Number.isFinite(n)||n<1e-12)throw new RangeError('invalid rotation');
 return q.map(v=>v/n);
}
export function limitRagdollJointContinuous({rotation,maxSwing=Math.PI,minTwist=-Math.PI,maxTwist=Math.PI,previous=null,threshold=1e-6}={}){
 const base=limitRagdollJoint({rotation,maxSwing,minTwist,maxTwist});
 if(!Number.isFinite(threshold)||threshold<1e-12||threshold>0.01)throw new RangeError('invalid ambiguity threshold');
 const prior=previous===null?null:unit(previous.rotation);
 if(prior&&(!Number.isFinite(previous.twist)||Math.abs(previous.twist)>Math.PI))throw new RangeError('invalid prior twist');
 const q=unit(rotation),d=Math.hypot(q[0],q[3]);
 const ambiguous=d<=threshold;
 let out=base.rotation,twist=base.twistAngle,appliedTwist=base.appliedTwist;
 if(ambiguous){
  twist=prior?previous.twist:0;
  appliedTwist=clamp(twist,minTwist,maxTwist);
  // The dominant yz component fixes the initial gauge independently of q/-q.
  const sign=(Math.abs(q[1])>=Math.abs(q[2])?q[1]:q[2])<0?-1:1;
  const y=q[1]*sign,z=q[2]*sign,n=Math.hypot(y,z);
  const c=Math.cos(twist/2),s=Math.sin(twist/2),k=Math.sin(base.appliedSwing/2)/n;
  const Y=(y*c-z*s)*k,Z=(z*c+y*s)*k,W=Math.cos(base.appliedSwing/2);
  const C=Math.cos(appliedTwist/2),S=Math.sin(appliedTwist/2);
  const a=[W*S,Y*C+Z*S,Z*C-Y*S,W*C];
  const b=[W*S,-a[1],-a[2],W*C];
  // Select the swing gauge nearest the last projected pose when history exists.
  out=prior&&Math.abs(dot(b,prior))>Math.abs(dot(a,prior))?b:a;
 }
 out=unit(out);
 if(prior&&dot(out,prior)<0)out=neg(out);
 out=Object.freeze(out.map(v=>v===0?0:v));
 const state=Object.freeze({rotation:out,twist});
 return Object.freeze({...base,rotation:out,twistAngle:twist,appliedTwist,limited:base.appliedSwing!==base.swingAngle||appliedTwist!==twist,ambiguous,measuredTwist:base.twistAngle,mode:ambiguous?'held-twist':'reference',state});
}
