import assert from 'node:assert/strict';
import {stepFluidDrag} from '../src/dungeon/astra_fluid_drag_v1.mjs';
const base={velocity:[10,0,0],fluidVelocity:[0,0,0],mass:2,density:1,area:1,coefficient:1,dt:1};
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(b)));
near(stepFluidDrag(base).velocity[0],10/3.5);
for(let i=0;i<1000;i++){
 const b={...base,velocity:[i-500,3,-7],fluidVelocity:[2,-1,4],dt:i/20};
 const a=stepFluidDrag(b),h=stepFluidDrag({...b,dt:b.dt/2}),z=stepFluidDrag({...b,dt:b.dt/2,velocity:h.velocity});
 for(let j=0;j<3;j++)near(a.velocity[j],z.velocity[j]);
 assert.ok(a.relativeEnergyLost>=0);
 assert.ok(a.relativeSpeed<=Math.hypot(...b.velocity.map((v,j)=>v-b.fluidVelocity[j])));
}
assert.deepEqual(stepFluidDrag({...base,dt:0}).velocity,base.velocity);
assert.throws(()=>stepFluidDrag({...base,mass:0}),RangeError);
assert.throws(()=>stepFluidDrag({...base,velocity:[1,,2]}),RangeError);
console.log('PASS: 1000 semigroup/energy cases plus analytic and invalid input checks');
