import assert from 'node:assert/strict';
import {negotiateBackend as run} from '../src/dungeon/astra_webgpu_negotiation_v1.mjs';
const device={},context={},webgl=()=>context;
const adapter={features:new Set(['a']),limits:{maxBufferSize:100},requestDevice:async()=>device};
const gpu={requestAdapter:async()=>adapter};
assert.equal((await run({gpu,webgl})).device,device);
assert.equal((await run({gpu,webgl,preferWebGPU:false})).reason,'disabled');
assert.equal((await run({webgl})).reason,'unavailable');
assert.equal((await run({gpu:{requestAdapter:async()=>null},webgl})).reason,'no-adapter');
assert.equal((await run({gpu,webgl,requiredFeatures:['b']})).reason,'missing-feature');
assert.equal((await run({gpu,webgl,requiredLimits:{maxBufferSize:101}})).reason,'missing-limit');
assert.equal((await run({gpu:{requestAdapter:async()=>{throw Error()}},webgl})).reason,'webgpu-init-failed');
assert.equal((await run({gpu:{requestAdapter:async()=>({...adapter,requestDevice:async()=>null})},webgl})).reason,'no-device');
assert.equal((await run({webgl:()=>null})).kind,'unavailable');
assert.equal((await run({webgl})).context,context);
for(let i=0;i<200;i++){
 const r=await run({gpu,webgl,requiredLimits:{maxBufferSize:i}});
 assert.equal(r.kind,i<=100?'webgpu':'webgl');
}
await assert.rejects(()=>run({webgl,requiredFeatures:Array(2)}),TypeError);
await assert.rejects(()=>run({webgl,requiredLimits:{x:NaN}}),TypeError);
for(const key of ['minUniformBufferOffsetAlignment','minStorageBufferOffsetAlignment']){
 const g={requestAdapter:async()=>({...adapter,limits:{[key]:64}})};
 assert.equal((await run({gpu:g,webgl,requiredLimits:{[key]:256}})).kind,'webgpu');
 assert.equal((await run({gpu:g,webgl,requiredLimits:{[key]:32}})).reason,'missing-limit');
}
for(const factory of [()=>{throw Error()},async()=>{throw Error()}]){
 const r=await run({webgl:factory});
 assert.equal(r.kind,'unavailable');
 assert.equal(r.fallbackError,'webgl-init-failed');
}
console.log('220 assertions passed');
