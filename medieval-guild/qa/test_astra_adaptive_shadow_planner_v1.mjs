import assert from 'node:assert/strict';
import {planShadowCascades as plan} from '../src/dungeon/astra_adaptive_shadow_planner_v1.mjs';
const base={near:1,far:100,count:2,lambda:1,resolution:1024,bounds:[{x:0,y:0,radius:10},{x:2,y:3,radius:30}]};
assert.deepEqual(plan(base).splits,[1,10,100]);
assert.deepEqual(plan({...base,lambda:0}).splits,[1,50.5,100]);
assert.throws(()=>plan({...base,near:0}),TypeError);
assert.throws(()=>plan({...base,bounds:[{},{}]}),TypeError);
assert.throws(()=>plan({...base,resolution:2}),TypeError);
let seed=123;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
for(let i=0;i<500;i++){
 const b={x:rand()*2000-1000,y:rand()*2000-1000,radius:.01+rand()*100};
 const c=plan({...base,count:1,bounds:[b],resolution:16+Math.floor(rand()*2048)}).cascades[0];
 assert.equal(Math.abs(c.x-b.x)+b.radius<=c.half,true);
 assert.equal(Math.abs(c.y-b.y)+b.radius<=c.half,true);
 assert.equal(Math.abs(c.x/c.texel-Math.round(c.x/c.texel))<1e-7,true);
}
const a=plan({...base,count:1,bounds:[{x:0,y:0,radius:10}]}).cascades[0];
const b=plan({...base,count:1,bounds:[{x:a.texel*.4,y:-a.texel*.4,radius:10}]}).cascades[0];
assert.equal(a.x,b.x);assert.equal(a.y,b.y);
assert.throws(()=>plan({...base,near:1,far:1+Number.EPSILON,count:4,bounds:Array(4).fill(base.bounds[0])}),RangeError);
assert.equal(Object.is(b.y,0),true);
assert.equal(Object.is(plan({...base,count:1,bounds:[{x:-0,y:-0,radius:10}]}).cascades[0].x,0),true);
console.log('1510 assertions passed');
