import test from 'node:test';
import assert from 'node:assert/strict';
import {sweepTerrain} from '../src/shared/darkengine_flight_terrain_contact_v1.js';
test('descending contact',()=>{const r=sweepTerrain([0,10,0],[0,-10,0],()=>2);assert.equal(r.status,'hit');assert.ok(Math.abs(r.fraction-.4)<1e-5);});
test('hill between clear endpoints',()=>assert.equal(sweepTerrain([-10,5,0],[10,5,0],x=>10-Math.abs(x)).status,'hit'));
test('missing tile and budget are not clear',()=>{assert.equal(sweepTerrain([0,10,0],[0,0,0],()=>undefined).status,'unresolved');assert.equal(sweepTerrain([0,10,0],[0,0,0],()=>0,{maxSamples:2}).status,'unresolved');});
test('clear terrain',()=>assert.equal(sweepTerrain([0,10,0],[5,10,0],()=>0).status,'clear'));
