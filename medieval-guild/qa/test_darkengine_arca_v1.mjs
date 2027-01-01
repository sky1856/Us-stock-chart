import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLandingPatch,planDistricts} from '../src/shared/darkengine_surface_v1.js';
import {createArcaSurface,buildArcaRoads} from '../src/shared/darkengine_arca_surface_v1.js';
import {createArcaMotion,createHangarScale} from '../src/shared/darkengine_arca_motion_v1.js';
import {createArcaWalker,arcaMaterial,createArcaVeil,createArcaRigLod} from '../src/shared/darkengine_arca_rig_v1.js';
import {createArcaIntegration} from '../src/shared/darkengine_arca_integration_v1.js';
import {createWorldStream} from '../src/shared/darkengine_world_stream_v1.js';
import {solveTwoBoneIK} from '../../inputs/364/medieval-guild/src/dungeon/darkchoco_waterfoam_decals_ik_v49.js';
import * as cloth from '../../inputs/365/medieval-guild/src/dungeon/darkchoco_terrain_lights_cloth_v49.js';
import {createWalker} from '../../inputs/1028/medieval-guild/src/shared/darkengine_walker_v1.js';
const grid=(fn,w=21,spacing=1,ox=-10,oz=-10)=>({width:w,spacing,points:Float64Array.from(Array.from({length:w*w},(_,i)=>{const x=ox+i%w*spacing,z=oz+Math.floor(i/w)*spacing;return [x,fn(x,z),z];}).flat())});
const plane=()=>createArcaSurface(grid(()=>0));
const road=(points=[[-4,0,0],[0,0,0],[4,0,0]],width=2)=>({siteId:'a',nodes:[{id:'x',x:points[0][0],z:points[0][2]},{id:'y',x:points.at(-1)[0],z:points.at(-1)[2]}],edges:[{id:'bridge',from:'x',to:'y',kind:'bridge',width,points}]});
const approx=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
test('A01 seven canonical terrain seeds match the reference grid',()=>{
 for(const seed of [121,192,63,218,486,532,693]){
  const p=buildLandingPatch(seed),s=createArcaSurface(p);assert.equal(s.sample(0,-112).kind,'water');
  for(const [x,z] of [[678,480],[-920,200],[1250,-1200],[0,0]]){const v=s.sample(x,z);approx(v.y,Math.max(-6,p.ground(x,z)),1e-5);approx(Math.hypot(...v.normal),1);}
  assert.equal(s.sample(1601,0),null);assert.equal(s.trace([0,-112],[500,0]).reason,'water');
  assert.ok(planDistricts(p).buildings.length>0);
 }
});
test('A01 continuous water/edge/slope and narrow deck step',()=>{
 const s=createArcaSurface(grid(x=>-x),{waterY:-2});
 const r=s.trace([0,0],[4,0],{maxSlopeRad:1,maxStep:.5});assert.equal(r.reason,'water');approx(r.t,.5);
 assert.equal(plane().trace([0,0],[20,0]).reason,'boundary');approx(plane().trace([0,0],[20,0]).t,.5);
 assert.equal(s.trace([0,0],[1,0],{maxSlopeRad:.2}).reason,'slope');
 const decks=buildArcaRoads(road([[.123,1,0],[.143,1,0]],.1)).decks;
 const p=createArcaSurface(grid(()=>0),{decks});const hit=p.trace([0,0],[1,0]);assert.equal(hit.reason,'step');approx(hit.t,.123);
});
test('A05 ribbon shares exact collision triangles and reports foundation overlap',()=>{
 const m=buildArcaRoads(road([[-4,0,0],[0,0,0],[4,0,2]]),{buildings:[{id:'b',x:0,z:0,r:.5}]});
 assert.equal(m.indices.length,12);assert.ok(m.conflicts.some(c=>c.building==='b'));
 const s=createArcaSurface(grid(()=>-9),{decks:m.decks});assert.equal(s.sample(-2,0).kind,'deck');assert.equal(s.trace([-3,0],[-1,0]).ok,true);
 assert.equal(s.sample(-2,3).kind,'water');assert.throws(()=>buildArcaRoads(road([[-4,0,0],[0,0,0],[-4,0,0]])));
});
const makeMotion=(s=plane(),sweep=()=>null)=>createArcaMotion({surface:s,sweep,position:[0,0],routeRevision:'r1',speed:4});
test('A02 earliest collision and released/disabled inputs stop immediately',()=>{
 const m=makeMotion(plane(),(a,b,r,{dt})=>dt===0?null:({t:.4,id:'thin-wall',normal:[0,0,-1]}));
 const s=m.step(.25,{forward:1});assert.equal(s.reason,'collision:thin-wall');approx(s.position[1],.4-1e-5);
 assert.deepEqual(s.velocity,[0,0]);assert.equal(m.step(.1,{enabled:false,forward:1}).reason,'power');
 const a=makeMotion();a.step(.25,{forward:1});assert.equal(a.step(.1).motion,'idle');
});
test('A02 terrain wins earlier than host collision',()=>{
 const s=createArcaSurface(grid((x,z)=>z>.1?-9:0));const m=makeMotion(s,(a,b,r,{dt})=>dt===0?null:({t:.99,id:'wall',normal:[0,0,-1]}));const a=m.step(.25,{forward:1});assert.equal(a.reason,'slope');assert.ok(a.position[1]<.99);
});
test('A08 deterministic replay, cancellation rollback, version rejection and legacy migration',()=>{
 const a=makeMotion(),b=makeMotion(),steps=Array.from({length:10},()=>({dt:.1,input:{forward:.5,turn:.1}}));
 assert.deepEqual(a.replay(steps).state,b.replay(steps).state);
 const old=a.save();assert.equal(a.replay(steps,{cancel:i=>i===3}).ok,false);assert.deepEqual(a.save(),old);
 assert.throws(()=>a.restore({...old,routeRevision:'bad'}));assert.deepEqual(a.save(),old);
 a.restore({version:1,position:[1,0,2]},{allowLegacy:true});assert.deepEqual(a.snapshot().position,[1,2]);
});
test('A03 existing walker and CHOCO solver with slope and contact checks',()=>{
 const s=createArcaSurface(grid((x,z)=>z*.07,81,1,-40,-40));
 const bridge=createArcaWalker({surface:s,createWalker,solveTwoBoneIK});
 const signals=()=>({left_foot_grounded:bridge.walker.pose.legs[0].planted,right_foot_grounded:bridge.walker.pose.legs[1].planted});
 assert.equal(bridge.inspect(signals()).ok,true);bridge.walker.command('walk');
 for(let i=0;i<100;i++){bridge.walker.update(.01);const r=bridge.inspect(signals());assert.equal(r.ok,true,JSON.stringify(r.feet));}
 assert.equal(bridge.inspect({left_foot_grounded:!signals().left_foot_grounded,right_foot_grounded:signals().right_foot_grounded}).ok,false);
 assert.throws(()=>createArcaWalker({surface:createArcaSurface(grid(()=>-10)),createWalker,solveTwoBoneIK}));
});
test('A04 two pilot heights, physical floor, collision camera and return',()=>{
 const scale=createHangarScale({floorAt:()=>3,clearance:()=>true});const pose={position:[0,3,0],forward:[0,0,1],up:[0,1,0]};
 for(const i of [0,1]){
  assert.equal(scale.enter({position:[0,3,0],pilotIndex:i,shipPosition:[0,3,0],doorOpen:true,stationary:true}),true);
  const cam=scale.view(.25,pose,()=>.5);assert.equal(cam.obstructed,true);assert.ok(cam.near>=.025);
  assert.equal(scale.exit({doorOpen:false,stationary:true}),null);
  assert.deepEqual(scale.exit({doorOpen:true,stationary:true}),[0,3,0]);approx(scale.view(0,pose).eye[1],3+[1.78,1.65][i]*.92);
 }
});
test('A06 material presets preserve emission, fallback and grazing highlights',()=>{
 assert.equal(arcaMaterial(null).fallback,true);assert.equal(arcaMaterial(1).metalness,1);
 assert.ok(arcaMaterial(0,{viewCos:0}).fresnel>arcaMaterial(0).fresnel);
 assert.equal(arcaMaterial(3,{quality:'low'}).emissive,arcaMaterial(3).emissive);
 assert.equal(arcaMaterial(4,{quality:'high'}).transmission,.25);assert.equal(arcaMaterial(4,{quality:'low'}).transmission,0);
});
test('A07 real CHOCO cloth core, pinned anchor, blocked armor and idempotent buffer release',()=>{
 let uploads=0,releases=0;
 const veil=createArcaVeil({core:cloth,pinWeights:[1,0,0,0,0],upload:()=>uploads++,release:()=>releases++});
 const opts={anchor:[0,2,0],wind:[0,0,1],groundY:0};
 for(let i=0;i<30;i++)assert.equal(veil.advance(.02,opts).ok,true);
 const r=veil.advance(.02,{...opts,armor:[{center:[0,1.8,0],radius:1}]});assert.equal(r.ok,false);assert.equal(uploads,30);
 assert.equal(veil.dispose(),true);assert.equal(veil.dispose(),false);assert.equal(releases,1);
});
test('A09 distance hysteresis, quality, outline, exposure and visual cadence',()=>{
 const l=createArcaRigLod();assert.equal(l.update({distance:55,frame:1}).level,1);assert.equal(l.update({distance:44,frame:1}).level,1);
 const far=l.update({distance:200,frame:3,quality:'low',light:4});assert.equal(far.level,2);assert.equal(far.updateVisualBones,false);assert.equal(far.outline,true);assert.ok(far.exposure<1);
});
test('A10 real world stream navigation, motion, save, restore and scene cleanup',async()=>{
 const motion=makeMotion(),hangar=createHangarScale({floorAt:()=>0,clearance:()=>true});let releases=0;
 const stream=createWorldStream({world:{definition:{planets:[{id:'p',system:'s'}]},at:()=>({systems:[{id:'s',owner:'f'}]})},sites:[{id:'a',planet:'p',radius:6371000,longitude:0,latitude:0}],revision:'r1',
 createStreamCoordinator:({load})=>({request:load,cancel(){},close(){},snapshot:()=>({})}),load:async({state,own})=>{own(()=>releases++);return {layer:state.layer};}});
 const integration=createArcaIntegration({stream,motion,hangar,site:'a'});
 assert.equal(await integration.go('ground'),false);for(const l of ['cluster','planet','city','ground'])assert.equal(await integration.go(l),true);
 integration.step(.1,{forward:1});const s=integration.save();integration.step(.1,{forward:1});assert.equal(await integration.restore(s),true);assert.deepEqual(motion.snapshot().position,s.motion.position);
 assert.equal(await integration.go('hangar'),true);assert.equal(integration.enter({position:[0,0,0],shipPosition:[0,0,0],doorOpen:true,stationary:true}),true);
 assert.equal(await integration.go('ground'),false);assert.deepEqual(integration.exit({doorOpen:true,stationary:true}),[0,0,0]);
 assert.equal(integration.dispose().errors,0);assert.equal(releases,6);assert.equal(integration.dispose(),false);
});
test('A03 stair step support checks against existing walker',()=>{
 const stair={sample:(x,z)=>({kind:'deck',y:.32*Math.floor(z/2.2+.5),normal:[0,1,0],slopeRad:0})};
 const b=createArcaWalker({surface:stair,createWalker,solveTwoBoneIK});b.walker.command('walk');
 let measured=false;
 for(let i=0;i<120;i++){b.walker.update(.01);const p=b.walker.pose;
  const r=b.inspect({left_foot_grounded:p.legs[0].planted,right_foot_grounded:p.legs[1].planted});
  assert.equal(r.ok,true,JSON.stringify(r.feet));measured||=r.feet.some(f=>f.planted&&f.point[1]>.3);
 }
 assert.equal(measured,true);
});
test('A05 level junction fills diagonal gap and refuses height mismatch',()=>{
 const net={siteId:'s',nodes:[{id:'o',x:0,z:0},{id:'a',x:-4,z:0},{id:'b',x:0,z:4}],edges:[
 {id:'a',from:'a',to:'o',kind:'road',width:2,points:[[-4,0,0],[0,0,0]]},
 {id:'b',from:'o',to:'b',kind:'road',width:2,points:[[0,0,0],[0,0,4]]}]};
 const r=buildArcaRoads(net);assert.ok(r.decks.some(d=>d.id==='junction:o'));
 const s=createArcaSurface(grid(()=>-9),{decks:r.decks});
 assert.equal(s.sample(.2,-.2).kind,'deck');
 net.edges[1].points[0][1]=2;assert.ok(buildArcaRoads(net).conflicts.some(x=>x.reason==='junction-height-mismatch'));
});
test('A06 material renderer adapter supplies PBR parameters and releases once',async()=>{
 const {createArcaRenderMaterial}=await import('../src/shared/darkengine_arca_rig_v1.js');
 class Color{setRGB(...v){this.rgb=v;return this;}}
 let count=0;class Standard{constructor(params){this.params=params;}dispose(){count++;}}
 class Physical extends Standard{}
 const T={Color,MeshStandardMaterial:Standard,MeshPhysicalMaterial:Physical};
 const high=createArcaRenderMaterial(T,0);assert.equal(high.material.params.clearcoat,.65);assert.ok(high.material instanceof Physical);
 const low=createArcaRenderMaterial(T,4,{quality:'low'});assert.equal(low.material.params.transparent,true);assert.equal(low.material.params.depthWrite,false);assert.ok(!(low.material instanceof Physical));
 high.dispose();high.dispose();low.dispose();assert.equal(count,2);
});
test('A07 unsafe armor hides stale geometry before host release',()=>{
 const visible=[];const v=createArcaVeil({core:cloth,pinWeights:[1,0,0,0,0],setVisible:x=>visible.push(x)});
 assert.equal(v.advance(.02,{anchor:[0,2,0]}).visible,true);
 assert.equal(v.advance(.02,{anchor:[0,2,0],armor:[{center:[0,1.8,0],radius:1}]}).visible,false);
 assert.deepEqual(visible,[true,false]);v.dispose();assert.equal(visible.at(-1),false);
});

test('A02 occupied spawn rejected, occupancy and motion intervals are explicit',()=>{
 let calls=[];const sweep=(a,b,r,o)=>{calls.push(o.dt);return a[0]===10?{t:0,id:'wall',normal:[1,0,0]}:null;};
 assert.throws(()=>createArcaMotion({surface:plane(),sweep,position:[10,0],routeRevision:'r1'}),/occupied spawn/);
 const m=makeMotion(plane(),sweep);m.step(.125,{forward:1});m.restore(m.save());assert.deepEqual(calls,[0,0,.125,0]);
});
