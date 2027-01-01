import test from 'node:test';
import assert from 'node:assert/strict';
import {sweepSurface} from '../src/shared/darkengine_flight_contact_v1.js';
test('fast descent detects crossing even when endpoint exits far side',()=>{
 const r=sweepSurface([0,0,20],[0,0,-20],10);
 assert.equal(r.hit,true);assert.equal(r.fraction,.25);assert.deepEqual(r.normal,[0,0,1]);
});
test('miss and outward motion',()=>{
 assert.equal(sweepSurface([20,0,0],[30,0,0],10).hit,false);
 assert.equal(sweepSurface([20,20,0],[-20,20,0],10).hit,false);
});
test('initial overlap and invalid input',()=>{
 assert.equal(sweepSurface([0,0,1],[0,0,20],10).initialOverlap,true);
 assert.throws(()=>sweepSurface([NaN,0,0],[0,0,0],10));
});
