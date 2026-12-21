import assert from 'node:assert/strict';
import {textureFootprint} from '../src/dungeon/astra_gpu_texture_footprint_v1.mjs';
const b={width:4,height:4,format:'rgba8'};
assert.equal(textureFootprint(b).bytes,64);
assert.equal(textureFootprint({...b,mips:3}).bytes,84);
assert.equal(textureFootprint({...b,layers:6}).bytes,384);
assert.equal(textureFootprint({...b,samples:4}).bytes,256);
assert.equal(textureFootprint({width:5,height:5,format:'bc1'}).bytes,32);
assert.equal(textureFootprint({width:1,height:1,format:'astc6x6'}).bytes,16);
for(const p of [{format:['bc3']},{format:Object('bc3')},{format:'toString'},{width:0},{mips:4},{samples:3},{samples:4,mips:2},{format:'bc1',samples:4}])assert.throws(()=>textureFootprint({...b,...p}),TypeError);
for(let w=1;w<=32;w++)for(let h=1;h<=32;h++){
 assert.equal(textureFootprint({width:w,height:h,format:'bc3'}).bytes,Math.ceil(w/4)*Math.ceil(h/4)*16);
 assert.equal(textureFootprint({width:w,height:h,format:'rgba16f',layers:2}).bytes,w*h*16);
}
console.log('2062 assertions passed');
