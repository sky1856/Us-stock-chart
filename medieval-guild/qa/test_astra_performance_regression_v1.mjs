import assert from 'node:assert/strict';
import {compareFrameRuns as run} from './astra_performance_regression_v1.mjs';
const baseline={key:'device-scene-settings',ms:Array(100).fill(10)},candidate={...baseline,ms:Array(100).fill(10)},b={baseline,candidate};
assert.equal(run(b).status,'pass');
assert.equal(run(b).baseline.fps,100);
assert.equal(run({...b,candidate:{...candidate,key:'other'}}).reason,'scenario-mismatch');
assert.equal(run({...b,candidate:{...candidate,ms:[10]}}).reason,'insufficient-samples');
assert.equal(run({...b,candidate:{...candidate,ms:Array(100).fill(20)}}).status,'regression');
const tail=run({...b,candidate:{...candidate,ms:[...Array(98).fill(10),30,30]}});
assert.equal(tail.checks.p95,true);
assert.equal(tail.checks.p99,false);
assert.equal(run({...b,candidate:{...candidate,ms:[...Array(94).fill(10),...Array(6).fill(20)]}}).checks.slowFraction,false);
assert.throws(()=>run({...b,candidate:{...candidate,ms:Array(100)}}),TypeError);
assert.throws(()=>run({...b,budgetMs:0}),TypeError);
for(let i=1;i<=500;i++){
 const v=i/10,r=run({...b,candidate:{...candidate,ms:Array(100).fill(v)}});
 assert.equal(r.checks.p95,v<=11);
 assert.equal(r.checks.p99,v<=11.5);
 assert.equal(r.status,v<=11?'pass':'regression');
}
console.log('1510 assertions passed');
