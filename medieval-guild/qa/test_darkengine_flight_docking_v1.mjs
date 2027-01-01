import test from 'node:test';
import assert from 'node:assert/strict';
import {dockingGuidance as guide, createDockingSession as session} from '../src/shared/darkengine_flight_docking_v1.js';
const good={vehicleId:'ship',portId:'port',position:[0,0,0.04],velocity:[0,0,0],attitudeError:0,angularSpeed:0,clearance:true};
const sample=(frame,overrides={})=>({...good,frame,time:frame*.1,...overrides});
const newSession=()=>session(good);
test('capture needs position, linear speed, full attitude and angular speed',()=>{
  assert.equal(guide(good).eligible,true);
  for(const change of [{position:[.09,0,0]},{velocity:[.1,0,0]},{attitudeError:.04},{angularSpeed:.09},{clearance:false}])
    assert.equal(guide({...good,...change}).eligible,false);
});
test('invalid and blocked observations fail closed',()=>{
  for(const o of [null,{}, {...good,velocity:[0,NaN,0]}, {...good,angularSpeed:-1},{...good,position:Array(3)},{...good,clearance:false}])
    assert.deepEqual(guide(o),{phase:'hold',desiredVelocity:[0,0,0],eligible:false});
});
test('guidance limits speed and retreats if misaligned near the port',()=>{
  const g=guide({...good,position:[10,0,1]});
  assert.equal(g.phase,'align');assert.ok(g.desiredVelocity[0]<0);assert.ok(g.desiredVelocity[2]>0);
  assert.ok(Math.hypot(...g.desiredVelocity)<=2+1e-12);
  assert.equal(guide({...good,position:[0,0,-1]}).phase,'abort');
  assert.ok(guide({...good,position:[0,0,.1]}).desiredVelocity[2]<0);
});
test('continuous stable observations request capture; only matching host receipt latches',()=>{
  const s=newSession();
  assert.equal(s.step(sample(0)).request,null);
  assert.equal(s.step(sample(1)).request,null);
  assert.equal(s.step(sample(2)).request,null);
  const request=s.step(sample(4)).request; // missing frame resets dwell
  assert.equal(request,null);
  for(let i=5;i<=7;i++)s.step(sample(i));
  const r=s.step(sample(8)).request;
  assert.ok(r); assert.equal(s.confirm({...r,portId:'wrong',latched:true}),false);
  assert.equal(s.confirm({...r,latched:false}),false);
  assert.equal(s.confirm({...r,latched:true}),true);
  assert.equal(s.state,'docked');assert.equal(s.abort(),false);
});
test('loss of clearance revokes capture; stale observations cannot advance dwell',()=>{
  const s=newSession();
  let r;
  for(let i=0;i<=5;i++)r=s.step(sample(i)).request;
  assert.ok(r);assert.equal(s.step(sample(5)).phase,'stale');
  assert.equal(s.confirm({...r,latched:true}),false);
  assert.equal(s.step(sample(6,{clearance:false})).request,null);
  assert.equal(s.confirm({...r,latched:true}),false);
  assert.equal(s.step(sample(7,{portId:'wrong'})).phase,'stale');
});
test('time gap restarts dwell and overshoot aborts',()=>{
  const s=newSession();
  for(let i=0;i<=3;i++)s.step(sample(i));
  assert.equal(s.step(sample(4,{time:3})).request,null);
  assert.equal(s.step(sample(5,{time:3.1,position:[0,0,-1]})).state,'aborted');
});
test('invalid limits and identity are rejected',()=>{
  assert.throws(()=>session({vehicleId:'',portId:'a'}),TypeError);
  assert.throws(()=>guide(good,{captureDistance:9}),RangeError);
  assert.throws(()=>guide(good,{maxSpeed:NaN}),RangeError);
});
test('ideal velocity follower converges from an offset approach',()=>{
  let p=[1.2,-.9,12],v=[0,0,0],g;
  for(let i=0;i<1000;i++){
    g=guide({...good,position:p,velocity:v});
    if(g.eligible)break;
    v=g.desiredVelocity;p=p.map((x,j)=>x+v[j]*.05);
  }
  assert.equal(g.eligible,true);
});
