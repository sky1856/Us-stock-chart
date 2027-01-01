import test from 'node:test';
import assert from 'node:assert/strict';
import {relativePosition,gravityAt,circularOrbitSpeed} from '../src/shared/darkengine_flight_precision_v1.js';
test('subtract before GPU float conversion',()=>assert.deepEqual(relativePosition([1e9+.125,0,0],[1e9,0,0]),[.125,0,0]));
test('gravity and orbit',()=>{assert.ok(Math.abs(gravityAt([0,0,10],100)[2]+1)<1e-12);assert.equal(circularOrbitSpeed(10,1000),10);});
test('invalid gravity',()=>assert.throws(()=>gravityAt([0,0,0],100)));
