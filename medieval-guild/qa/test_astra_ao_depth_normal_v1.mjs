import assert from 'node:assert/strict';
import {estimateLocalAO as ao,filterAO as filter} from '../src/dungeon/astra_ao_depth_normal_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const close=(a,b)=>Math.abs(a-b)<1e-10;
const p=[0,0,0],n=[0,0,1];
ok(ao({position:p,normal:n,samples:[[.2,0,0],[0,.2,0],null]}).visibility===1,'flat plane');
ok(ao({position:p,normal:n,samples:[[0,0,-.2],[0,0,2],p]}).visibility===1,'behind/outside/self');
const near=ao({position:p,normal:n,samples:[[0,0,.2]]}),far=ao({position:p,normal:n,samples:[[0,0,.8]]});
ok(near.occlusion>far.occlusion);ok(close(near.occlusion,.64));
ok(ao({position:p,normal:n,samples:[[0,0,.2],null]}).occlusion<near.occlusion);
const center={visibility:.9,depth:2,normal:n};
ok(filter({center,samples:[{visibility:0,depth:4,normal:n,distance:1},{visibility:0,depth:2,normal:[1,0,0],distance:1}]}).visibility===.9,'edge protection');
ok(filter({center,samples:[{visibility:.3,depth:2,normal:n,distance:1}]}).visibility<.9);
let seed=951;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const rot=v=>[-v[1],v[0],v[2]],shift=v=>[v[0]+8,v[1]-3,v[2]+4];
for(let k=0;k<4000;k++){
 const normal=[rand()-.5,rand()-.5,rand()-.5],position=[rand(),rand(),rand()],radius=.2+rand()*3,bias=rand()*.4,strength=rand()*4;
 const samples=Array.from({length:16},()=>rand()<.2?null:[position[0]+rand()-.5,position[1]+rand()-.5,position[2]+rand()-.5]);
 const o={position,normal,samples,radius,bias,strength},a=ao(o);
 let expected=0;const norm=Math.sqrt(normal.reduce((s,v)=>s+v*v,0));
 for(const q of samples){if(!q)continue;const v=q.map((x,i)=>x-position[i]),l=Math.sqrt(v.reduce((s,x)=>s+x*x,0));if(l<radius&&l>1e-12){const c=v.reduce((s,x,i)=>s+x*normal[i],0)/(l*norm);expected+=Math.max(0,(c-bias)/(1-bias))*Math.pow(1-l/radius,2);}}
 expected=Math.min(1,expected*strength/samples.length);
 ok(close(a.occlusion,expected),'scalar oracle');ok(a.visibility>=0&&a.visibility<=1);
 ok(close(a.visibility,ao({...o,position:shift(rot(position)),normal:rot(normal),samples:samples.map(q=>q&&shift(rot(q)))}).visibility),'rigid transform');
 ok(ao({...o,strength:strength/2}).occlusion<=a.occlusion+1e-12);
 ok(a.contributors<=a.support&&a.support<=samples.length);
 const z=1+rand(),c={visibility:rand(),depth:z,normal:n},v=rand();
 const f=filter({center:c,samples:[{visibility:v,depth:z,normal:n,distance:rand()*2},{visibility:0,depth:z+10,normal:n,distance:0}]});
 ok(f.accepted===1&&f.visibility>=Math.min(c.visibility,v)-1e-12&&f.visibility<=Math.max(c.visibility,v)+1e-12);
}
for(const args of [{radius:0},{bias:1},{strength:-1},{normal:[0,0,0]},{samples:new Array(1)},{samples:[[NaN,0,0]]}]){
 assert.throws(()=>ao({position:p,normal:n,samples:[],...args}),RangeError);checks++;
}
const samples=[null];samples[Symbol.iterator]=()=>{throw Error('iterator invoked')};
ok(ao({position:p,normal:n,samples}).visibility===1);
assert.throws(()=>filter({center,samples:[],depthSigma:0}),RangeError);checks++;
console.log('PASS '+checks+' checks; 4000 randomized AO/filter cases; flat visibility=1; near occlusion='+near.occlusion.toFixed(6)+' far='+far.occlusion.toFixed(6));

const malicious=[0,0,1];malicious[Symbol.iterator]=function*(){yield NaN;};malicious.map=()=>{throw Error('map invoked');};
ok(close(ao({position:p,normal:malicious,samples:[[0,0,.2]]}).occlusion,.64),'normal iterator ignored');
ok(filter({center:{...center,normal:malicious},samples:[{visibility:.3,depth:2,normal:malicious,distance:1}]}).visibility<.9);
let accessed=0;const getter=[0,0,1];Object.defineProperty(getter,'2',{get(){accessed++;return 1;}});
assert.throws(()=>ao({position:p,normal:getter,samples:[]}),RangeError);checks++;
assert.throws(()=>filter({center:{...center,normal:getter},samples:[]}),RangeError);checks++;ok(accessed===0);
const inherited=[0,0,,];Object.setPrototypeOf(inherited,{2:1});
assert.throws(()=>ao({position:p,normal:inherited,samples:[]}),RangeError);checks++;
console.log('Fixed vector snapshot PASS; total '+checks);
