import test from 'node:test';
import assert from 'node:assert/strict';
import {supportPolygon} from '../src/shared/darkengine_flight_support_polygon_v1.js';
const feet=[[-2,-1],[2,-1],[2,1],[-2,1]];
test('center stable',()=>{const r=supportPolygon(feet,[0,0]);assert.equal(r.stable,true);assert.equal(r.margin,1);});
test('edge and outside unstable',()=>{assert.equal(supportPolygon(feet,[2,0]).stable,false);assert.equal(supportPolygon(feet,[3,0]).margin,-1);});
test('collinear contacts unstable',()=>assert.equal(supportPolygon([[0,0],[1,0],[2,0]],[1,0]).stable,false));
test('duplicate contacts and invalid input',()=>{assert.equal(supportPolygon([...feet,feet[0]],[0,0]).polygon.length,4);assert.throws(()=>supportPolygon(feet,[NaN,0]));});
