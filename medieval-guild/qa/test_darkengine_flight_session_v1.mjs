import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlightSession} from '../src/shared/darkengine_flight_session_v1.js';
const config={radius:6371000,atmosphere:100000};
test('continuous descent and prediction',()=>{
 const s=createFlightSession(config,{position:[0,0,6471200],velocity:[0,0,-1000]});
 assert.equal(s.snapshot().phase,'space');
 assert.equal(s.predict(2).layer,'planet');
 for(let i=0;i<4;i++)s.step(.1);
 assert.equal(s.snapshot().phase,'atmosphere');
 assert.ok(s.atmosphere().densityRatio>0);
});
test('landing gate and takeoff motion',()=>{
 const s=createFlightSession(config,{position:[0,0,6371001]});
 assert.equal(s.landingGate({terrainHeight:0}).allowed,true);
 assert.equal(s.landingGate({terrainHeight:2}).allowed,false);
 s.step(.25,[0,0,20]);
 assert.equal(s.landingGate({terrainHeight:0}).allowed,false);
 assert.equal(s.vehiclePose().velocity[2],5);
});
test('invalid step preserves state',()=>{
 const s=createFlightSession(config,{position:[0,0,6371001]});
 const before=s.snapshot();
 assert.throws(()=>s.step(1));
 assert.throws(()=>s.step(.1,[0,NaN,0]));
 assert.deepEqual(s.snapshot(),before);
});
test('long session finite and bounded visual',()=>{
 const s=createFlightSession(config,{position:[0,0,6471000],velocity:[100,0,0]});
 for(let i=0;i<10000;i++)s.step(.01);
 assert.ok(s.snapshot().position.every(Number.isFinite));
 assert.ok(s.atmosphere().entryVisual>=0&&s.atmosphere().entryVisual<=1);
});
test('external configuration changes cannot alter atmosphere independently of navigation',()=>{
 const input={radius:6371000,atmosphere:100000};
 const s=createFlightSession(input,{position:[0,0,6421000],velocity:[8000,0,0]});
 const before=s.atmosphere(), state=s.snapshot();
 input.atmosphere=1;input.radius=10000;
 assert.deepEqual(s.atmosphere(),before);
 assert.deepEqual(s.snapshot(),state);
 input.atmosphere=NaN;
 assert.deepEqual(s.atmosphere(),before);
});
