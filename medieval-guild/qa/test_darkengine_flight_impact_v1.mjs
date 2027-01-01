import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveImpact} from '../src/shared/darkengine_flight_impact_v1.js';
test('inelastic landing',()=>{const r=resolveImpact({velocity:[3,-10,0],normal:[0,1,0],mass:100});assert.ok(Math.hypot(...r.velocity)===0);assert.equal(r.impulse,1000);assert.ok(Math.abs(r.energyLost-5450)<1e-8);});
test('elastic bounce',()=>{const r=resolveImpact({velocity:[3,-10,0],normal:[0,2,0],mass:100,restitution:1,friction:0});assert.deepEqual(r.velocity,[3,10,0]);assert.equal(r.energyLost,0);});
test('outward velocity unchanged',()=>assert.deepEqual(resolveImpact({velocity:[1,2,3],normal:[0,1,0],mass:1}).velocity,[1,2,3]));
test('invalid normal',()=>assert.throws(()=>resolveImpact({velocity:[0,-1,0],normal:[0,0,0],mass:1})));
