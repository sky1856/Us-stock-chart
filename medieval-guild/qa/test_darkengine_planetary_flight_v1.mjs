import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlightCore} from '../src/shared/darkengine_planetary_flight_v1.js';
const core=createFlightCore({radius:6371000,atmosphere:100000});
test('coordinate round trips',()=>{
 for(const latitude of [-89,-45,0,45,89])for(const longitude of [-179,-90,0,90,179])for(const altitude of [-10,0,2000,100000,1e7]){
 const p=core.locate(core.position({latitude,longitude,altitude}));
 assert.ok(Math.abs(p.latitude-latitude)<1e-8);
 assert.ok(Math.abs(p.longitude-longitude)<1e-8);
 assert.ok(Math.abs(p.altitude-altitude)<1e-7);
 }
});
test('hysteresis prevents boundary chatter',()=>{
 assert.equal(core.classify(99950,'space'),'space');
 assert.equal(core.classify(99899,'space'),'atmosphere');
 assert.equal(core.classify(100050,'atmosphere'),'atmosphere');
 assert.equal(core.classify(100100,'atmosphere'),'space');
 assert.equal(core.classify(2050,'ground'),'ground');
 assert.equal(core.classify(2101,'ground'),'atmosphere');
 assert.equal(core.classify(1950,'atmosphere'),'atmosphere');
 assert.equal(core.classify(1900,'atmosphere'),'ground');
});
test('invalid inputs rejected',()=>{
 assert.throws(()=>core.locate([0,0,0]));
 assert.throws(()=>core.locate([NaN,0,0]));
 assert.throws(()=>core.classify(Infinity));
 assert.throws(()=>core.position({latitude:91,longitude:0,altitude:0}));
});
test('reference surface is not terrain collision',()=>{
 const s=core.sample([0,0,6370990]);
 assert.equal(s.belowReferenceSurface,true);
 assert.equal(s.layer,'ground');
});
