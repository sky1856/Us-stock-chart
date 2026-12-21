import assert from 'node:assert/strict';
import {shadowPenumbra,filterShadow} from '../src/dungeon/astra_pcss_reference_v1.mjs';
const b={receiver:10,searchDepths:[5,5,12],lightRadius:2,maxRadius:10};
assert.equal(shadowPenumbra(b).radius,2);
assert.equal(shadowPenumbra(b).blockers,2);
assert.equal(shadowPenumbra({...b,searchDepths:[10,12]}).radius,0);
assert.equal(shadowPenumbra({...b,maxRadius:1}).radius,1);
assert.equal(shadowPenumbra({...b,lightRadius:0}).radius,0);
assert.equal(filterShadow({receiver:10,depths:[5,10,12]}),2/3);
assert.throws(()=>shadowPenumbra({...b,searchDepths:Array(3)}),TypeError);
assert.throws(()=>filterShadow({receiver:10,depths:[NaN]}),TypeError);
for(let i=1;i<=500;i++){
 const p=shadowPenumbra({...b,receiver:5+i/10,searchDepths:[5]});
 assert.equal(p.radius>=0&&p.radius<=10,true);
 assert.equal(p.radius>=shadowPenumbra({...b,receiver:5+(i-1)/10,searchDepths:[5]}).radius,true);
}
assert.throws(()=>shadowPenumbra({receiver:1e160,searchDepths:[1e-160],lightRadius:1e-160,maxRadius:1e200}),TypeError);
assert.throws(()=>filterShadow({receiver:1e-13,depths:[1]}),TypeError);
assert.equal(shadowPenumbra({receiver:1e12,searchDepths:[1e-12],lightRadius:1e12,maxRadius:1e12}).radius,1e12);
console.log('1011 assertions passed');
