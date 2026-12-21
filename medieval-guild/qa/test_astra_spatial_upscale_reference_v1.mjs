import assert from 'node:assert/strict';
import {upscaleSample as sample} from '../src/dungeon/astra_spatial_upscale_reference_v1.mjs';
const corners=[[0,0,0],[1,1,1],[0,0,0],[1,1,1]];
assert.deepEqual(sample({corners,x:.25,y:.5,edgeStrength:0}),[.25,.25,.25]);
assert.equal(sample({corners,x:.25,y:.5})[0]<.25,true);
assert.equal(sample({corners,x:.75,y:.5})[0]>.75,true);
assert.deepEqual(sample({corners,x:0,y:0,sharpen:1}),corners[0]);
assert.deepEqual(sample({corners,x:1,y:1,sharpen:1}),corners[3]);
assert.throws(()=>sample({corners:Array(4),x:0,y:0}),TypeError);
assert.throws(()=>sample({corners,x:NaN,y:0}),TypeError);
let seed=123;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
for(let j=0;j<500;j++){
 const c=Array.from({length:4},()=>Array.from({length:3},rand));
 const x=rand(),y=rand(),v=sample({corners:c,x,y,sharpen:rand()});
 for(let i=0;i<3;i++){const s=c.map(p=>p[i]);assert.equal(v[i]>=Math.min(...s)&&v[i]<=Math.max(...s),true);}
 const flat=[rand(),rand(),rand()],f=sample({corners:Array(4).fill(flat),x,y,sharpen:1});
 assert.deepEqual(f,flat);
}
const gray=v=>[v,v,v];
for(let i=0;i<=100;i++)for(const edgeStrength of [0,1])for(const sharpen of [0,.5,1]){
 const y=i/100;
 const a=sample({corners:[0,.2,0,.8].map(gray),x:1,y,edgeStrength,sharpen});
 const b=sample({corners:[.2,.2,.8,.8].map(gray),x:0,y,edgeStrength,sharpen});
 assert.deepEqual(a,b);
 const c=sample({corners:[0,0,.2,.8].map(gray),x:y,y:1,edgeStrength,sharpen});
 const d=sample({corners:[.2,.8,.3,.9].map(gray),x:y,y:0,edgeStrength,sharpen});
 assert.deepEqual(c,d);
}
console.log('3219 assertions passed');
