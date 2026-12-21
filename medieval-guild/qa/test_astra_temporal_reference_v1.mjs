import assert from 'node:assert/strict';
import {temporalJitter,previousUV,resolveTemporal} from '../src/dungeon/astra_temporal_reference_v1.mjs';
const base={current:[1,1,1],history:[10,0,2],neighbors:[[0,0,0],[2,2,2]],expectedDepth:10,historyDepth:10,historyWeight:.5};
assert.deepEqual(resolveTemporal(base),{accepted:true,color:[1.5,.5,1.5]});
for(const patch of [{reset:true},{historyDepth:12},{history:null},{historyDepth:NaN},{expectedDepth:0}]){
 assert.deepEqual(resolveTemporal({...base,...patch}),{accepted:false,color:[1,1,1]});
}
assert.deepEqual(previousUV([.5,.5],[.25,-.25]),[.25,.75]);
assert.equal(previousUV([0,0],[.1,0]),null);
assert.throws(()=>previousUV(Array(2),[0,0]),TypeError);
assert.throws(()=>resolveTemporal({...base,neighbors:Array(2)}),TypeError);
assert.throws(()=>temporalJitter(-1,100,100),TypeError);
for(let i=0;i<256;i++){
 const j=temporalJitter(i,1920,1080);
 assert.deepEqual(j,temporalJitter(i%16,1920,1080));
 assert.equal(Math.abs(j[0])<=.5/1920,true);
 assert.equal(Math.abs(j[1])<=.5/1080,true);
}
console.log('779 assertions passed');
