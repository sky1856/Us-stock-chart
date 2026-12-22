// Opt-in CPU host adapter for #547. Parent-local +X, radians, [x,y,z,w].
// Keep state per joint; reset on teleport, bind-pose or joint identity changes.
// No dynamics or global continuity guarantee. Near-singular handoffs use bounded parameter steps. Reset history if limits change.
import {limitRagdollJoint} from './astra_ragdoll_joint_limit_v1.mjs';
export const MODULE_ID='astra_ragdoll_twist_continuity_v1';
export const MODULE_VERSION='1.1.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze(['astra_ragdoll_joint_limit_v1'])});
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const neg=q=>q.map(v=>-v);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// Decompose a projected pose with its known applied twist, including swing=pi.
function parameters(q,tw){
 const c=Math.cos(tw/2),s=Math.sin(tw/2);
 const sign=q[0]*s+q[3]*c<0?-1:1;
 const y=sign*(q[1]*c-q[2]*s),z=sign*(q[2]*c+q[1]*s);
 return {sw:2*Math.atan2(Math.hypot(y,z),Math.hypot(q[0],q[3])),phi:Math.atan2(z,y),tw};
}
function compose(sw,phi,tw){
 const w=Math.cos(sw/2),y=Math.sin(sw/2)*Math.cos(phi),z=Math.sin(sw/2)*Math.sin(phi),c=Math.cos(tw/2),s=Math.sin(tw/2);
 return [w*s,y*c+z*s,z*c-y*s,w*c];
}
function unit(q){
 if(!Array.isArray(q)||q.length!==4||!q.every(Number.isFinite))throw new RangeError('invalid rotation');
 const n=Math.hypot(...q);
 if(!Number.isFinite(n)||n<1e-12)throw new RangeError('invalid rotation');
 return q.map(v=>v/n);
}
export function limitRagdollJointContinuous({rotation,maxSwing=Math.PI,minTwist=-Math.PI,maxTwist=Math.PI,previous=null,threshold=1e-6,maxStep=0.1}={}){
 const base=limitRagdollJoint({rotation,maxSwing,minTwist,maxTwist});
 if(!Number.isFinite(threshold)||threshold<1e-12||threshold>0.01)throw new RangeError('invalid ambiguity threshold');
 if(!Number.isFinite(maxStep)||maxStep<=0||maxStep>Math.PI)throw new RangeError('invalid maxStep');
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
 let appliedSwing=base.appliedSwing,transitioning=false;
 if(prior&&(ambiguous||previous.ambiguous||previous.transitioning)){
  const old=limitRagdollJoint({rotation:prior,maxSwing,minTwist,maxTwist});
  const oldTw=old.singular&&Number.isFinite(previous.appliedTwist)?clamp(previous.appliedTwist,minTwist,maxTwist):old.appliedTwist;
  const a=parameters(prior,oldTw),b=parameters(out,appliedTwist);
  a.sw=clamp(a.sw,0,maxSwing);b.sw=clamp(b.sw,0,maxSwing);
  if(a.sw<1e-12)a.phi=b.phi;
  if(b.sw<1e-12)b.phi=a.phi;
  const ds=b.sw-a.sw,dt=b.tw-a.tw,dp=Math.atan2(Math.sin(b.phi-a.phi),Math.cos(b.phi-a.phi));
  // Triangle inequality: swing magnitude + axis conjugation (2*axis delta) + twist.
  const cost=Math.abs(ds)+2*Math.abs(dp)+Math.abs(dt);
  if(cost>maxStep){
   const f=maxStep/cost;
   appliedSwing=clamp(a.sw+ds*f,0,maxSwing);
   appliedTwist=clamp(a.tw+dt*f,minTwist,maxTwist);
   out=compose(appliedSwing,a.phi+dp*f,appliedTwist);
   transitioning=true;
  }
 }
 out=unit(out);
 if(prior&&dot(out,prior)<0)out=neg(out);
 out=Object.freeze(out.map(v=>v===0?0:v));
 const state=Object.freeze({rotation:out,twist,appliedTwist,ambiguous,transitioning});
 return Object.freeze({...base,rotation:out,twistAngle:twist,appliedSwing,appliedTwist,limited:appliedSwing!==base.swingAngle||appliedTwist!==twist,ambiguous,transitioning,measuredTwist:base.twistAngle,mode:transitioning?'bounded-handoff':ambiguous?'held-twist':'reference',state});
}
