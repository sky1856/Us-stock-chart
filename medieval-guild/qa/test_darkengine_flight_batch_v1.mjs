import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlightAnimation} from '../src/shared/darkengine_flight_animation_v1.js';
import {createCockpitCamera} from '../src/shared/darkengine_flight_camera_v1.js';
import {createFlightPropulsion} from '../src/shared/darkengine_flight_propulsion_v1.js';
import {createPlanetaryRoutes} from '../src/shared/darkengine_flight_routes_v1.js';
import {createFlightDemo} from '../src/shared/darkengine_flight_demo_v1.js';
const request={vehicleId:'v',portId:'p',frame:1};
test('door opens monotonically and blocked passage prevents closing',()=>{
 const a=createFlightAnimation();for(let i=0;i<8;i++)a.step(.25,{openDoor:true});
 assert.equal(a.snapshot().doorOpen,true);
 assert.equal(a.step(.25,{}).doorProgress,1);
 assert.ok(a.step(.25,{passageClear:true}).doorProgress<1);
});
test('capture animation resets for a different request and revokes on loss',()=>{
 const a=createFlightAnimation({latchSeconds:1});
 for(let i=0;i<4;i++)a.step(.25,{captureRequest:request});
 assert.equal(a.snapshot().visualCaptureReady,true);
 assert.equal(a.step(.25,{captureRequest:{...request,frame:2}}).latchProgress,.25);
 assert.equal(a.step(.25,{}).visualCaptureReady,false);
 assert.equal(a.step(.25,{docked:true}).latchProgress,1);
 assert.throws(()=>a.step(NaN));
});
const ship={position:[0,0,0],forward:[0,0,-1],up:[0,1,0]};
test('cockpit blends smoothly, respects near clip and extracts body basis',()=>{
 const c=createCockpitCamera();const initial=c.step(0,ship);c.setMode('cockpit');
 const partial=c.step(.05,ship);assert.ok(partial.blend>0&&partial.blend<1);assert.ok(partial.near<initial.near);
 for(let i=0;i<12;i++)c.step(.25,ship);
 const end=c.step(0,ship);assert.equal(end.blend,1);assert.deepEqual(end.eye,[0,1.2,-.4]);
 assert.throws(()=>c.step(.1,{...ship,up:ship.forward}));
});
test('camera collision shortens chase offset and rejects invalid hit',()=>{
 const c=createCockpitCamera(),a=c.step(0,ship),b=c.step(0,ship,()=>.5);
 assert.ok(Math.hypot(...b.eye)<Math.hypot(...a.eye));assert.equal(b.obstructed,true);
 assert.throws(()=>c.step(.1,ship,()=>NaN));
});
test('thrust ramps and fuel accounting caps partial burnout',()=>{
 const p=createFlightPropulsion({dryMass:100,fuelMass:.1,maxThrust:1000,burnRate:10,spoolRate:100});
 const r=p.step(.1,[1,1,0]);assert.equal(r.fuel,0);assert.equal(r.burned,.1);assert.ok(Math.hypot(...r.acceleration)<2);
 assert.deepEqual(p.step(.1,[1,0,0]).acceleration,[0,0,0]);
});
test('disabled thrust is zero and malformed command does not burn fuel',()=>{
 const p=createFlightPropulsion();const before=p.fuel;
 assert.throws(()=>p.step(.1,[0,NaN,0]));assert.equal(p.fuel,before);
 assert.deepEqual(p.step(.1,[1,0,0],{enabled:false}).acceleration,[0,0,0]);
 const x=p.step(.1,[1,0,0]);assert.ok(x.throttle[0]<1&&x.fuel<before);
});
const network={nodes:['a','b','c'].map(id=>({id})),edges:[
 {id:'fast',from:'a',to:'c',seconds:1,fuel:10},{id:'ab',from:'a',to:'b',seconds:2,fuel:2},{id:'bc',from:'b',to:'c',seconds:2,fuel:2},
 {id:'blocked',from:'a',to:'c',seconds:0,fuel:0,blocked:true},{id:'cycle',from:'b',to:'a',seconds:0,fuel:0}]};
test('routes respect fuel, time, direction and blocked lanes',()=>{
 const r=createPlanetaryRoutes(network);assert.equal(r.plan('a','c').seconds,1);
 assert.deepEqual(r.plan('a','c',{fuelBudget:4}).legs.map(e=>e.id),['ab','bc']);
 assert.equal(r.plan('c','a').reason,'unreachable');assert.equal(r.plan('a','c',{fuelBudget:3}).reason,'unreachable');
 assert.equal(r.plan('a','c',{maxLabels:1}).reason,'search-limit');
});
test('route graph is insulated from input mutation',()=>{
 const n=structuredClone(network),r=createPlanetaryRoutes(n);n.edges[0].seconds=100;
 assert.equal(r.plan('a','c').seconds,1);assert.throws(()=>createPlanetaryRoutes({...network,edges:[...network.edges,network.edges[0]]}));
});
test('integrated demo docks only after door opens and latch animation finishes',()=>{
 const d=createFlightDemo();d.setAutomatic(true);
 for(let i=0;i<30;i++)d.step(.05);
 assert.equal(d.snapshot().docking,'approaching');assert.equal(d.snapshot().position[2],8);
 d.setDoor(true);let requested=false;
 for(let i=0;i<3000&&d.snapshot().docking!=='docked';i++){
  const s=d.step(.05);if(s.docking==='capture-requested')requested=true;
 }
 assert.equal(requested,true);assert.equal(d.snapshot().docking,'docked');
 assert.deepEqual(d.snapshot().position,[0,0,0]);assert.ok(d.snapshot().fuel<200);
 assert.equal(d.planRoute(100).fuel,85);
 d.setCamera('cockpit');for(let i=0;i<100;i++)d.step(.05);
 assert.equal(d.snapshot().camera.blend,1);
});
