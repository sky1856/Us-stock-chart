import test from 'node:test';
import assert from 'node:assert/strict';
import {buildRouteNetwork,createArcaSweep,createRigidBodyHost} from '../modules/arca_muse_spatial_v1.js';
import {createSceneHost,inspectModel,wireHostModules} from '../modules/arca_muse_assets_v1.js';
import {createQualityHost,createMemoryHost,createStellarContinuity,runSessionCheck,createVideoHost} from '../modules/arca_muse_runtime_v1.js';
import {buildArcaRoads,createArcaSurface} from '../src/shared/darkengine_arca_surface_v1.js';
import {createResourceRegistry,createMediaBindings} from '../modules/arca_muse_browser_host_v1.js';
import {buildLandingPatch} from '../src/shared/darkengine_surface_v1.js';
import {createArcaMotion,createHangarScale} from '../src/shared/darkengine_arca_motion_v1.js';
import {createArcaIntegration} from '../src/shared/darkengine_arca_integration_v1.js';
import {createWorldStream} from '../src/shared/darkengine_world_stream_v1.js';
import * as physics from '../../inputs/muse/1030/medieval-guild/modules/rigid_body_physics_v1.js';
import * as load from '../../inputs/muse/1016/medieval-guild/modules/asset_load_contract_v1.js';
import * as gate from '../../inputs/muse/1022/medieval-guild/modules/catalog_caution_gate_v1.js';
import * as admission from '../../inputs/muse/1023/medieval-guild/modules/scene_asset_admission_v1.js';
import * as wiring from '../../inputs/muse/1031/medieval-guild/modules/host_wiring_recovery_contract_v1.js';
import * as quality from '../../inputs/muse/1033/medieval-guild/modules/performance_budget_v1.js';
import * as memory from '../../inputs/muse/1034/medieval-guild/modules/memory_recovery_v1.js';
import * as stability from '../../inputs/muse/1032/medieval-guild/modules/long_session_stability_guard_v1.js';
import * as video from '../../inputs/muse/1035/medieval-guild/modules/video_host_wiring_contract_v1.js';
import {createStellarWorld} from '../../inputs/muse/1026/medieval-guild/src/shared/darkengine_stellar_world_v1.js';
import sample from '../../inputs/muse/1026/medieval-guild/preview/arca-stellar-world.json' with {type:'json'};
const patch=(f=()=>0)=>({width:7,spacing:10,points:Array.from({length:49},(_,k)=>[k%7*10,f(k%7,Math.floor(k/7)),Math.floor(k/7)*10]).flat()});
const sites=[{id:'port',x:10,z:30},{id:'city',x:50,z:30},{id:'outskirts',x:50,z:50}];
test('M01 deterministic road + bridge shared A05 geometry and actual A01 trace',()=>{
 const p=patch(x=>x===3?-10:0),opt={siteId:'planet-a',patch:p,sites};
 const g=buildRouteNetwork(opt);assert.deepEqual(g,buildRouteNetwork({...opt,sites:[...sites].reverse()}));assert.equal(g.isolated.length,0);
 assert(g.edges.some(e=>e.kind==='bridge'));const geom=buildArcaRoads(g);assert(geom.decks.length>0);
 const surface=createArcaSurface(p,{decks:geom.decks});assert.equal(surface.trace([10,30],[50,30]).ok,true);
});
test('M01 bridge length bound and isolated water site',()=>{
 const g=buildRouteNetwork({siteId:'planet-a',patch:patch(x=>x===3?-10:0),sites:[...sites,{id:'water',x:30,z:30}],maxBridgeCells:0});
 assert(g.isolated.some(x=>x.id==='water'&&x.reason==='invalid-land'));assert(g.isolated.some(x=>x.reason==='disconnected'));assert(!g.edges.some(e=>e.kind==='bridge'));
});
test('M02 high speed wall and moving sphere earliest hit',()=>{
 let colliders=[{id:'wall',kind:'box',center:[10,0,10],half:[.01,2,2]},{id:'body',kind:'sphere',center:[16,0,10],radius:1,displacement:[-14,0,0]}];
 const sweep=createArcaSweep({readColliders:()=>colliders,sweptSphereTOI:physics.sweptSphereTOI});
 assert.equal(sweep([0,0,10],[20,0,10],.5).id,'body');colliders.pop();assert(Math.abs(sweep([0,0,10],[20,0,10],.5).t-.4745)<1e-9);
 const motion=createArcaMotion({surface:createArcaSurface(patch()),sweep,position:[2,10],yaw:Math.PI/2,speed:100,routeRevision:'r1'});
 assert.equal(motion.step(.2,{forward:1}).reason,'collision:wall');assert(motion.snapshot().position[0]<9.49);
});
test('M02 actual pinned rigid-body contacts and integration',()=>{
 const world=physics.createWorld({bodies:[{id:'a',shape:{kind:'sphere',radius:1},mass:1,position:[0,0,0]},{id:'b',shape:{kind:'sphere',radius:1},mass:1,position:[1.5,0,0]}]});
 // The host read-only sweep is tested above; the canonical core owns dynamics.
 assert.equal(world.ok,true);const r=physics.stepWorld(world.state,{expectedTick:0,dt:.01,gravity:[0,0,0],autoContacts:true});assert(r.ok);assert(r.state.bodies[1].position[0]-r.state.bodies[0].position[0]>1.5);
});
const catalog=[{id:'required',status:'normal'},{id:'optional',status:'caution'},{id:'fallback',status:'normal'},{id:'blocked',status:'blocked'}];
const assets=[{id:'required',kind:'required'},{id:'optional',kind:'optional',fallbackId:'fallback'}];
const allowlist=[{id:'optional',reason:'diagnostic fallback',fallbackId:'fallback'}];
function sceneFixture(fail=[]){let t=0,log=[],live=new Set(),count={};const host={now:()=>t,wait:async ms=>{t+=ms;},load:async(id,ctx)=>{
 log.push('load:'+id+':'+ctx.attemptNo);count[id]=(count[id]??0)+1;if(fail.includes(id))throw Error('load');const key=id+':'+ctx.generation;live.add(key);return {id,release:async()=>{log.push('release:'+id);live.delete(key);}};},activate:async()=>true};
 return {host,live,log,count,scene:createSceneHost({...load,...gate,...admission,host})};}
test('M03/04 actual retry, optional fallback, rollback, previous scene retained',async()=>{
 const f=sceneFixture(['optional']);const req={sceneId:'scene',catalog,allowlist,assets};
 const r=await f.scene.open(req);assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.phase,'ready_degraded');assert.equal(f.count.optional,2);assert(f.live.has('fallback:1'));
 const bad=await f.scene.open({...req,assets:[{id:'blocked',kind:'required'}]});assert.equal(bad.ok,false);assert.equal(f.scene.state().active,1);
 f.host.activate=async()=>false;const fail=await f.scene.open(req);assert.equal(fail.ok,false);assert.equal(f.scene.state().active,1);assert.equal(f.live.size,2);
 assert.equal(await f.scene.dispose(),true);assert.equal(f.live.size,0);
});
test('M03 cancellation late handle is released, no activation',async()=>{
 const f=sceneFixture();let resolve;f.host.load=async id=>new Promise(r=>{resolve=()=>r({id,release:async()=>{f.log.push('late released');}});});
 const pending=f.scene.open({sceneId:'scene',catalog,assets:[{id:'required',kind:'required'}]});assert(f.scene.cancel());resolve();assert.equal((await pending).ok,false);assert.deepEqual(f.log,['late released']);assert.equal(f.scene.state().active,null);
});
test('M03 required failure never activates',async()=>{const f=sceneFixture(['required']);const r=await f.scene.open({sceneId:'scene',catalog,assets:[{id:'required',kind:'required'}]});assert(!r.ok);assert.equal(f.count.required,2);assert.equal(f.scene.state().active,null);});
test('M04 dependency recovery, reverse disposal',async()=>{
 let log=[],attempt=0;const contract={headSha:'abcdef12',catalogDigest:'a1b2c3d4',modules:[{id:'base',version:'1',kind:'lifecycle',required:true,timeoutMs:100,deps:[]},{id:'render',version:'1',kind:'lifecycle',required:true,timeoutMs:100,deps:['base']}]};
 const result=await wireHostModules({core:wiring,contract,generation:1,host:{now:()=>0,init:async id=>{log.push('init:'+id);if(id==='render'&&attempt++===0)throw Error('fail');return {release:async()=>{log.push('release:'+id);}};}}});
 assert.equal(result.ok,true,JSON.stringify(result));await result.dispose();assert.deepEqual(log,['init:base','init:render','init:render','release:render','release:base']);
});
const model=()=>({meshes:[{name:'armor_body',vertexCount:2},{name:'cloth_cape',vertexCount:3,pin_weights:new Float32Array([0,.5,1])}],materialId:{name:'material_id.png',width:2,height:2,pixels:new Uint8Array([0,1,2,4])}});
test('M05 decoded assets, invalid index/weights quarantine',()=>{assert(inspectModel(model()).ok);const m=model();m.materialId.pixels[0]=5;assert(!inspectModel(m).ok);m.meshes[1].pin_weights[0]=NaN;assert(inspectModel(m).errors.includes('pin_weights:cloth_cape'));});
test('M05 rejected decoded required mesh is released',async()=>{const f=sceneFixture();f.host.load=async id=>{const m=model();m.materialId.pixels[0]=9;return {id,decoded:m,release:async()=>f.log.push('released')};};const r=await f.scene.open({sceneId:'scene',catalog,assets:[{id:'required',kind:'required',inspect:true}],maxRetries:0});assert(!r.ok);assert.deepEqual(f.log,['released']);});
test('M06 hysteresis applies only after real tier readback',async()=>{
 let tier='high',calls=[];const q=createQualityHost({core:quality,config:{sceneId:'scene',generation:1,tier,downAfter:2,upAfter:3},host:{readTier:()=>tier,applyTier:async x=>{calls.push(x);tier=x;}}});
 const win=i=>({frames:Array(120).fill(19),windowStartMs:i*2000,windowEndMs:(i+1)*2000,memoryMB:700,drawCalls:500,triangles:1000});
 await q.observe(win(0));assert.equal(calls.length,0);assert.equal((await q.observe(win(1))).status,'apply-acknowledged');assert.equal(tier,'medium');
});
test('M06 failed application rolls back, no false acknowledgment',async()=>{
 let tier='high';const q=createQualityHost({core:quality,config:{sceneId:'scene',generation:1,tier,downAfter:1},host:{readTier:()=>tier,applyTier:async x=>{if(x==='high')tier=x;}}});
 const r=await q.observe({frames:Array(120).fill(25),windowStartMs:0,windowEndMs:2000,memoryMB:700,drawCalls:500,triangles:1000});assert(!r.ok);assert.equal(q.state().tier,'high');
});
const R=(id,kind,bytes,over={})=>({id,kind,bytes,refCount:0,pinned:false,lastUsedTick:0,ownerAlive:true,generation:1,...over});
test('M07 release CAS, pinned protection, checkpoint readback',async()=>{
 let rows=[R('cache','cache',700),R('active','geometry',300,{refCount:1})];const host={readResources:()=>rows,releaseIfUnused:async(id,g)=>{const r=rows.find(x=>x.id===id);if(!r||r.generation!==g||r.refCount)return false;rows=rows.filter(x=>x!==r);return true;}};
 const m=createMemoryHost({core:memory,host});const a=await m.recover({usedBytes:1000,budgetBytes:1000,tick:1});assert(a.ok,JSON.stringify(a));assert.deepEqual(rows.map(x=>x.id),['active']);assert((await m.validateRestore(a.checkpoint)).ok);
 rows[0].generation=2;assert(!(await m.validateRestore(a.checkpoint)).ok);assert(!(await m.recover({usedBytes:300,budgetBytes:1000,tick:1})).ok);
});
test('M07 failed release leaves resource and reports mismatch',async()=>{const rows=[R('cache','cache',1000)];const m=createMemoryHost({core:memory,host:{readResources:()=>rows,releaseIfUnused:async()=>false}});const r=await m.recover({usedBytes:1000,budgetBytes:1000,tick:1});assert(!r.ok);assert.equal(r.checkpoint,null);});
test('M08 historical seek separate from publication, tampered day/records rejected',()=>{
 const h=createStellarContinuity({createStellarWorld,definition:sample,day:360}),s=h.save();assert.equal(h.view().rigs[0].ready,false);
 h.seek(720);assert(h.restore(s));assert.equal(h.view().day,360);
 assert(!h.restore({...s,day:720}));const bad=structuredClone(s);bad.state.rigs[0].owner='forged';assert(!h.restore(bad));
 assert(!h.publish(sample,1));assert(h.publish(sample,2));assert(!h.restore(s));
});
test('M09 repeated scene opens and short-duration evidence stays HOLD',async()=>{
 const f=sceneFixture();const req={sceneId:'scene',catalog,assets:[{id:'required',kind:'required'}]};let t=0;
 const ops=Array.from({length:30},()=>async()=>{const r=await f.scene.open(req);return r.ok;});
 const r=await runSessionCheck({core:stability,host:{capture:()=>({tMs:t+=10,frameMs:12,memoryMb:100,resources:f.live.size})},operations:ops});
 assert(!r.ok);assert.equal(r.report.verdict,'insufficient_evidence');assert.equal(f.live.size,1);await f.scene.dispose();assert.equal(f.live.size,0);
});
const request=()=>({sceneId:'cutscene',attemptId:'attempt-1',generation:1,asset:{assetId:'video',sha256:'a'.repeat(64),durationSec:10,aspect:'21:9'},linger:{holdMs:500,fadeMs:1500},hostCapabilities:{videoPlayback:true,subtitleTrack:true,audioGainControl:true}});
function videoFixture(){let log=[],t=0;const acq=n=>async()=>{log.push(n);return async()=>log.push('undo:'+n);};const host={now:()=>t,lockInput:acq('input'),lockCamera:acq('camera'),duckAudio:acq('audio'),bindSubtitles:acq('subtitle'),playback:async()=>{log.push('play');},linger:async()=>log.push('linger'),stopPlayback:async()=>log.push('stop'),poster:async()=>log.push('poster')};return {host,log,setT:v=>t=v};}
test('M10 complete reverse playback cleanup',async()=>{const f=videoFixture(),v=createVideoHost({core:video,host:f.host});const r=await v.play(request());assert(r.ok);assert.equal(r.session.state,'done');assert.deepEqual(f.log,['input','camera','audio','subtitle','play','linger','stop','undo:subtitle','undo:audio','undo:camera','undo:input']);});
test('M10 error fallback and cancellation restore controls',async()=>{const f=videoFixture();f.host.playback=async()=>{throw Error('media');};const v=createVideoHost({core:video,host:f.host});assert.equal((await v.play(request())).outcome,'fallback');assert(f.log.indexOf('undo:input')<f.log.indexOf('poster'));
 f.host.playback=async(_,signal)=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('abort')),{once:true}));const p=v.play({...request(),generation:2});await new Promise(r=>setImmediate(r));assert(v.cancel());assert.equal((await p).outcome,'cancelled');
});

test('M02 rigid host render snapshot and read-only collision',()=>{const h=createRigidBodyHost({core:physics,bodies:[{id:'wall',shape:{kind:'box',halfExtents:[.1,2,2]},mass:0,position:[4,0,0]}]});assert.equal(h.sweep([0,0,0],[10,0,0],.5).id,'wall');assert.equal(h.snapshot().tick,0);assert.equal(h.step(.01).tick,1);});
test('M07 real registry disposes once and blocks in-use or wrong generation',async()=>{const m=createResourceRegistry();let released=0;m.register(R('a','geometry',100),async()=>released++);assert(m.reference('a',1));assert(!await m.releaseIfUnused('a',1));assert(m.reference('a',-1));assert(!await m.releaseIfUnused('a',2));assert(await m.releaseIfUnused('a',1));assert(!await m.releaseIfUnused('a',1));assert.equal(released,1);});
test('M08 internally consistent altered save day still fails authority',()=>{const w=createStellarWorld(sample),h=createStellarContinuity({createStellarWorld,definition:sample,day:360}),s=h.save();assert(!h.restore({...s,day:720,state:structuredClone(w.at(720))}));});
test('M10 actual media event binding, cleanup and mixer readback via EventTarget fixture',async()=>{
 class Media extends EventTarget{style={opacity:'1'};paused=true;src='';play(){this.paused=false;queueMicrotask(()=>this.dispatchEvent(new Event('ended')));return Promise.resolve();}pause(){this.paused=true;}removeAttribute(){this.src='';}load(){}}
 const element=new Media();let gain=.8,locked=0;const lock=async()=>{locked++;return async()=>locked--;};
 const host=createMediaBindings({element,mixer:{getGain:()=>gain,setGain:v=>gain=v},resolveAsset:async()=> 'blob:fixture',bindTrack:lock,lockInput:lock,lockCamera:lock,showPoster:async()=>{},wait:async()=>{}});
 const v=createVideoHost({core:video,host}),r=await v.play(request());assert(r.ok);assert.equal(gain,.8);assert.equal(locked,0);assert(element.paused);assert.equal(element.src,'');
});
test('M10 early skip held and permitted skip cleanup',async()=>{const f=videoFixture();f.host.playback=async(_,signal)=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('abort')),{once:true}));const v=createVideoHost({core:video,host:f.host}),p=v.play(request());await new Promise(r=>setImmediate(r));assert(!v.skip());f.setT(10000);assert(v.skip());assert.equal((await p).outcome,'skipped');assert(f.log.includes('undo:input'));});

test('M01 real #1029 161x161 patch route, not only fixture',()=>{const patch=buildLandingPatch(121),g=buildRouteNetwork({siteId:'site',patch,sites:[{id:'port',x:1060,z:-1332},{id:'city',x:1080,z:-1332}],width:8});assert.equal(g.isolated.length,0);assert.equal(g.edges.length,1);assert(buildArcaRoads(g).decks.length>0);});

test('M09 repeated real A10 walk/save/restore/layer changes and replay cancellation',async()=>{
 const surface=createArcaSurface(patch()),motion=createArcaMotion({surface,sweep:()=>null,position:[20,20],routeRevision:'r1'}),hangar=createHangarScale({floorAt:(x,z)=>surface.sample(x,z)?.y,clearance:()=>true});
 let live=0,t=0;
 const stream=createWorldStream({world:{definition:{planets:[{id:'p',system:'s'}]},at:()=>({systems:[{id:'s',owner:'f'}]})},sites:[{id:'a',planet:'p',radius:6371000,longitude:0,latitude:0}],revision:'r1',
 createStreamCoordinator:({load})=>({request:load,cancel(){},close(){},snapshot:()=>({})}),load:async({state,own})=>{live++;own(()=>live--);return {layer:state.layer};}});
 const app=createArcaIntegration({stream,motion,hangar,site:'a'});
 for(const l of ['cluster','planet','city','ground'])assert(await app.go(l));const initial=app.save();
 const operations=Array.from({length:30},()=>async()=>{app.step(.1,{forward:1});assert(await app.restore(initial));assert.deepEqual(motion.snapshot().position,initial.motion.position);const replay=motion.replay([{dt:.1,input:{forward:1}},{dt:.1,input:{forward:1}}],{cancel:i=>i===1});assert(!replay.ok);assert.deepEqual(motion.snapshot().position,initial.motion.position);assert(await app.go('hangar'));assert(await app.go('ground'));assert.equal(live,1);return true;});
 const r=await runSessionCheck({core:stability,host:{capture:()=>({tMs:++t*20,frameMs:12,memoryMb:100,resources:live})},operations});
 assert.equal(r.failures.length,0);assert.equal(r.report.verdict,'insufficient_evidence');assert.equal(app.dispose().errors,0);assert.equal(live,0);
});
test('M09 cancelled long-session runner stops dispatching work',async()=>{const signal=new AbortController(),ops=[async()=>{signal.abort();return true;},async()=>{throw Error('should not execute');}];let t=0;const r=await runSessionCheck({core:stability,host:{capture:()=>({tMs:++t,frameMs:12,memoryMb:100,resources:1})},operations:ops,signal:signal.signal});assert(r.cancelled);assert.equal(r.failures.length,0);assert.equal(r.samples.length,2);assert(!r.ok);});

test('M03/M05 invalid decoded handle released before successful retry and activation',async()=>{
 const f=sceneFixture();let n=0,activated=[],released=[];f.host.load=async id=>{const count=++n;return {id,decoded:count===1?undefined:model(),count,release:async()=>released.push(count)};};
 f.host.activate=async({handles})=>{activated=handles.map(h=>h.count);return true;};
 const r=await f.scene.open({sceneId:'scene',catalog,assets:[{id:'required',kind:'required',inspect:true}]});assert(r.ok);assert.deepEqual(activated,[2]);assert.deepEqual(released,[1]);await f.scene.dispose();assert.deepEqual(released,[1,2]);
});
test('M03/M05 thrown decoder accessor and failed release block activation/retry',async()=>{
 const f=sceneFixture();let count=0,releases=0,activate=0;f.host.load=async id=>{count++;return {id,get decoded(){throw Error('decode exception');},release:async()=>{releases++;throw Error('cleanup');}};};f.host.activate=async()=>{activate++;return true;};
 const r=await f.scene.open({sceneId:'scene',catalog,assets:[{id:'required',kind:'required',inspect:true}]});assert(!r.ok);assert.equal(count,1);assert.equal(activate,0);assert.equal(f.scene.state().cleanupPending,1);assert.equal(releases,2);
 assert(!(await f.scene.open({sceneId:'scene',catalog,assets:[{id:'required',kind:'required'}]})).ok);
});
test('M02 moving sphere/box relative CCD, exact interval and read-only tick fence',()=>{
 const sphere={id:'moving',shape:{kind:'sphere',radius:1},mass:1,position:[10,0,0],velocity:[-20,0,0]};
 const h=createRigidBodyHost({core:physics,bodies:[sphere],gravity:[0,0,0]});const p=[0,0,0];
 assert.equal(h.sweep(p,p,.5,{dt:0}),null);assert.equal(h.sweep(p,p,.5,{dt:.25}),null);assert(Math.abs(h.sweep(p,p,.5,{dt:1,expectedTick:0}).t-.425)<1e-9);
 assert.equal(h.snapshot().tick,0);h.step(.01);assert.throws(()=>h.sweep(p,p,.5,{dt:.1,expectedTick:0}),/stale sweep tick/);
 const box=createRigidBodyHost({core:physics,bodies:[{id:'box',shape:{kind:'box',halfExtents:[1,1,1]},mass:1,position:[10,0,0],velocity:[-20,0,0]}],gravity:[0,0,0]});assert(Math.abs(box.sweep(p,p,.5,{dt:1}).t-.425)<1e-9);
});
test('A02+M02 actual occupied spawn rejected without forecasting empty spawn',()=>{
 const surface=createArcaSurface(patch());const h=createRigidBodyHost({core:physics,bodies:[{id:'wall',shape:{kind:'box',halfExtents:[1,1,1]},mass:0,position:[10,0,10]}]});
 assert.throws(()=>createArcaMotion({surface,sweep:h.sweep,position:[10,10],routeRevision:'r1'}),/occupied spawn/);
 assert(createArcaMotion({surface,sweep:h.sweep,position:[20,20],routeRevision:'r1'}));
});
test('M10 failed cleanup retained, blocks new generation, retry restores before replay',async()=>{
 const f=videoFixture();let locked=0,fail=true;f.host.lockInput=async()=>{locked++;return async()=>{if(fail)throw Error('unlock');locked--;};};
 const v=createVideoHost({core:video,host:f.host}),r=await v.play(request());assert(!r.ok);assert.equal(r.outcome,'cleanup-pending');assert.equal(locked,1);assert.deepEqual(r.cleanupErrors,['lockInput']);
 const next={...request(),generation:2,attemptId:'attempt-2'};assert.equal((await v.play(next)).reason,'cleanup-pending');assert.equal(locked,1);
 assert(!(await v.retryCleanup()).ok);assert.equal(v.state().cleanupPending,1);fail=false;assert((await v.retryCleanup()).ok);assert.equal(locked,0);assert((await v.play(next)).ok);assert.equal(locked,0);
});
