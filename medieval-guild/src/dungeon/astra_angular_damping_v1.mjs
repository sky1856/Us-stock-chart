// Scalar joint-axis damping; host supplies effective inverse inertias in same axis.
// Exact isolated viscous relative-speed decay. No full tensor or orientation mutation.
export const MODULE_ID='astra_angular_damping_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const bounded=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
const inertia=x=>x===0||bounded(x,1e-9,1e6);
export function dampJointAxis({omegaA,omegaB,invInertiaA,invInertiaB,damping,dt,maxImpulse=1e12}={}){
 if(!bounded(omegaA,-1e6,1e6)||!bounded(omegaB,-1e6,1e6)||!inertia(invInertiaA)||!inertia(invInertiaB)||!bounded(damping,0,1e9)||!bounded(dt,0,60)||!bounded(maxImpulse,0,1e12))throw new RangeError('invalid damping input');
 const w=invInertiaA+invInertiaB,rel=omegaB-omegaA;
 const ideal=w===0?0:Math.abs(rel)*(-Math.expm1(-damping*w*dt))/w;
 const magnitude=Math.min(ideal,maxImpulse);
 const impulse=rel===0||magnitude===0?0:-Math.sign(rel)*magnitude;
 return Object.freeze({omegaA:omegaA-invInertiaA*impulse,omegaB:omegaB+invInertiaB*impulse,impulse,energyLost:magnitude*Math.max(0,Math.abs(rel)-0.5*w*magnitude),limited:magnitude<ideal});
}
