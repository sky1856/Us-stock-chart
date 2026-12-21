import assert from 'node:assert/strict';
import {outsideFrustum,certifiedOccluded} from '../src/dungeon/astra_visibility_reference_v1.mjs';
const planes=[[1,0,0,1],[-1,0,0,1],[0,1,0,1],[0,-1,0,1],[0,0,1,1],[0,0,-1,1]];
assert.equal(outsideFrustum({min:[1,0,0],max:[2,1,1]},planes),false);
assert.equal(outsideFrustum({min:[2,0,0],max:[3,1,1]},planes),true);
assert.equal(outsideFrustum({min:Array(3),max:[3,1,1]},planes),false);
assert.equal(outsideFrustum({min:[2,0,0],max:[3,1,1]},Array(6)),false);
const t={min:[.2,.2],max:[.4,.4],near:5,frame:1},o={min:[.1,.1],max:[.5,.5],far:2,frame:1,certifiedOpaque:true};
assert.equal(certifiedOccluded(t,o,1),true);
for(const p of [{frame:0},{certifiedOpaque:false},{far:5},{min:[.2,.1]},{far:NaN}])assert.equal(certifiedOccluded(t,{...o,...p},1),false);
let seed=7;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
for(let i=0;i<1000;i++){
 const min=Array.from({length:3},()=>rand()*6-3),max=min.map(v=>v+rand()*2);
 const expected=min.some((v,j)=>v>1||max[j]<-1);
 assert.equal(outsideFrustum({min,max},planes),expected);
}
console.log('1010 assertions passed');
