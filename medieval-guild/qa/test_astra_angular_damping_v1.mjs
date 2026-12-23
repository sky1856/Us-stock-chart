import assert from 'node:assert/strict';
import {dampJointAxis} from '../src/dungeon/astra_angular_damping_v1.mjs';
let checks=0;const ok=x=>{assert.ok(x);checks++};
const near=(a,b)=>ok(Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)));
for(let i=0;i<1000;i++){
 const p={omegaA:i%19-9,omegaB:i%23-11,invInertiaA:1+i%7,invInertiaB:1+i%5,damping:i%11,dt:i%17/10};
 const a=dampJointAxis(p),h=dampJointAxis({...p,dt:p.dt/2}),b=dampJointAxis({...p,dt:p.dt/2,omegaA:h.omegaA,omegaB:h.omegaB});
 near(a.omegaA,b.omegaA);near(a.omegaB,b.omegaB);
 near(a.omegaA/p.invInertiaA+a.omegaB/p.invInertiaB,p.omegaA/p.invInertiaA+p.omegaB/p.invInertiaB);
 near(a.energyLost,0.5*((p.omegaA**2-a.omegaA**2)/p.invInertiaA+(p.omegaB**2-a.omegaB**2)/p.invInertiaB));
 ok(a.energyLost>=0);ok(Math.abs(a.omegaB-a.omegaA)<=Math.abs(p.omegaB-p.omegaA)+1e-10);
}
const p={omegaA:0,omegaB:10,invInertiaA:0,invInertiaB:1,damping:1,dt:1};
near(dampJointAxis(p).omegaB,10*Math.exp(-1));near(dampJointAxis({...p,maxImpulse:1}).omegaB,9);
near(dampJointAxis({...p,invInertiaB:0}).impulse,0);
assert.throws(()=>dampJointAxis({...p,dt:-1}),RangeError);checks++;
console.log('PASS '+checks);

let reads=0;assert.throws(()=>dampJointAxis({...p,get omegaA(){reads++;return 0}}),RangeError);assert.equal(reads,0);
assert.throws(()=>dampJointAxis(Object.create(p)),RangeError);assert.throws(()=>dampJointAxis(null),RangeError);
const moving=dampJointAxis({...p,omegaA:10,omegaB:0});assert.ok(moving.omegaB>0&&moving.energyLost>0);
console.log('PASS input defense and moving kinematic reference');
