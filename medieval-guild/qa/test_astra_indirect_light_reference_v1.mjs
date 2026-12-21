import assert from 'node:assert/strict';
import {indirectDiffuse} from '../src/dungeon/astra_indirect_light_reference_v1.mjs';
const lobes=Array.from({length:6},(_,i)=>[i+1,i+1,i+1]),b={normal:[1,0,0],lobes,albedo:[1,1,1]};
for(let i=0;i<6;i++){const normal=[0,0,0];normal[Math.floor(i/2)]=i%2?-1:1;assert.equal(indirectDiffuse({...b,normal})[0],(i+1)/Math.PI);}
assert.equal(indirectDiffuse({...b,ao:0})[0],0);
assert.equal(indirectDiffuse({...b,metalness:1})[0],0);
assert.throws(()=>indirectDiffuse({...b,normal:[0,0,0]}),TypeError);
assert.throws(()=>indirectDiffuse({...b,lobes:Array(6)}),TypeError);
let seed=19;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
for(let i=0;i<500;i++){
 const normal=Array.from({length:3},()=>rand()*2-1),ao=rand(),metalness=rand();
 const a=indirectDiffuse({...b,normal,ao,metalness}),c=indirectDiffuse({...b,normal:normal.map(v=>v*10),ao,metalness});
 assert.equal(a.every(v=>v>=0&&v<=6/Math.PI),true);
 assert.equal(a.every((v,j)=>Math.abs(v-c[j])<1e-12),true);
 const flat=indirectDiffuse({...b,normal,lobes:Array(6).fill([2,2,2])});
 assert.equal(flat.every(v=>Math.abs(v-2/Math.PI)<1e-12),true);
}
console.log('1510 assertions passed');
