// Scalar joint-axis damping; host supplies effective inverse inertias in same axis.
// Exact isolated viscous relative-speed decay. No full tensor or orientation mutation.
export const MODULE_ID='astra_angular_damping_v1';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const bounded=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
const inertia=x=>x===0||bounded(x,1e-9,1e6);
// Data-only records; ordinary objects, not a security sandbox for Proxy objects.
function record(o){if(o===null||typeof o!=='object'||(Object.getPrototypeOf(o)!==Object.prototype&&Object.getPrototypeOf(o)!==null))throw new RangeError('invalid record');return o;}
function own(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d){if(k in o)throw new RangeError('inherited field');return undefined;}if(!Object.hasOwn(d,'value'))throw new RangeError('accessor field');return d.value;}
function snapshot(o,keys){record(o);const out=Object.create(null);for(const k of keys)out[k]=own(o,k);return out;}
// energyLost is relative-mode dissipation, not total dynamic-body kinetic energy.
// A moving kinematic axis can do work; maxImpulse is per call/substep.
export function dampJointAxis(input={}){
 const {omegaA,omegaB,invInertiaA,invInertiaB,damping,dt,maxImpulse=1e12}=snapshot(input,['omegaA','omegaB','invInertiaA','invInertiaB','damping','dt','maxImpulse']);
 if(!bounded(omegaA,-1e6,1e6)||!bounded(omegaB,-1e6,1e6)||!inertia(invInertiaA)||!inertia(invInertiaB)||!bounded(damping,0,1e9)||!bounded(dt,0,60)||!bounded(maxImpulse,0,1e12))throw new RangeError('invalid damping input');
 const w=invInertiaA+invInertiaB,rel=omegaB-omegaA;
 const ideal=w===0?0:Math.abs(rel)*(-Math.expm1(-damping*w*dt))/w;
 const magnitude=Math.min(ideal,maxImpulse);
 const impulse=rel===0||magnitude===0?0:-Math.sign(rel)*magnitude;
 return Object.freeze({omegaA:omegaA-invInertiaA*impulse,omegaB:omegaB+invInertiaB*impulse,impulse,energyLost:magnitude*Math.max(0,Math.abs(rel)-0.5*w*magnitude),limited:magnitude<ideal});
}
