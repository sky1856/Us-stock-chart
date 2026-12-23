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

let reads=0;const bad=[10,0,0];Object.defineProperty(bad,'0',{get(){reads++;return 10}});assert.throws(()=>stepFluidDrag({...base,velocity:bad}),RangeError);assert.equal(reads,0);
const inherited=[,0,0];Object.setPrototypeOf(inherited,{0:10});assert.throws(()=>stepFluidDrag({...base,velocity:inherited}),RangeError);
const custom=[10,0,0];custom.map=()=>{throw Error('map invoked')};custom[Symbol.iterator]=()=>{throw Error('iterator invoked')};assert.deepEqual(stepFluidDrag({...base,velocity:custom}),stepFluidDrag(base));
assert.throws(()=>stepFluidDrag(Object.create(base)),RangeError);assert.throws(()=>stepFluidDrag(null),RangeError);
assert.throws(()=>stepFluidDrag({...base,get mass(){reads++;return 2}}),RangeError);assert.equal(reads,0);
console.log('PASS input defense');
