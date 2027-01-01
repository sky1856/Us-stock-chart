import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlightStreamBridge} from '../src/shared/darkengine_flight_stream_bridge_v1.js';
test('deduplicates concurrent transitions and forwards prediction',async()=>{
 let calls=0,loads=0;
 const stream={state:null,async go(state){calls++;this.state=state;return true;}};
 const bridge=createFlightStreamBridge({site:'a',stream,session:{snapshot:()=>({layer:'ground'}),predict:()=>({latitude:1})},preload:async p=>{assert.equal(p.latitude,1);loads++;}});
 assert.deepEqual(await Promise.all([bridge.sync(),bridge.sync()]),[true,true]);
 assert.equal(calls,1);assert.equal(loads,1);
 await bridge.sync();assert.equal(calls,1);
});
test('close prevents late preload',async()=>{
 let finish,loads=0;
 const bridge=createFlightStreamBridge({site:'a',stream:{go:()=>new Promise(r=>{finish=r;})},session:{snapshot:()=>({layer:'ground'}),predict:()=>({})},preload:()=>{loads++;}});
 const work=bridge.sync();await Promise.resolve();bridge.close();finish(true);
 assert.equal(await work,false);assert.equal(loads,0);assert.equal(await bridge.sync(),false);
});
test('layer change during loading is reconciled before success',async()=>{
 let layer='planet',finish;const calls=[],loads=[];
 const stream={state:null,async go(state){
  calls.push(state.layer);
  if(calls.length===1)await new Promise(r=>{finish=r;});
  this.state=state;return true;
 }};
 const session={snapshot:()=>({layer}),predict:()=>({layer})};
 const bridge=createFlightStreamBridge({site:'a',stream,session,preload:async p=>loads.push(p.layer)});
 const first=bridge.sync();await Promise.resolve();
 layer='ground';const second=bridge.sync();finish();
 assert.deepEqual(await Promise.all([first,second]),[true,true]);
 assert.equal(stream.state.layer,'ground');
 assert.deepEqual(calls,['planet','ground']);assert.deepEqual(loads,['ground']);
});
test('layer change during preload also reconciles',async()=>{
 let layer='planet';const calls=[],loads=[];
 const stream={state:null,async go(state){calls.push(state.layer);this.state=state;return true;}};
 const bridge=createFlightStreamBridge({site:'a',stream,session:{snapshot:()=>({layer}),predict:()=>({layer})},preload:async p=>{loads.push(p.layer);if(p.layer==='planet')layer='ground';}});
 assert.equal(await bridge.sync(),true);
 assert.deepEqual(calls,['planet','ground']);assert.deepEqual(loads,['planet','ground']);
});
test('uncommitted or cancelled transition cannot report success',async()=>{
 for(const result of [false,true]){
  let loads=0;
  const bridge=createFlightStreamBridge({site:'a',stream:{state:null,go:async()=>result},session:{snapshot:()=>({layer:'ground'}),predict:()=>({})},preload:async()=>loads++});
  assert.equal(await bridge.sync(),false);assert.equal(loads,0);
 }
});
test('rapid persistent layer changes are bounded and allow a later retry',async()=>{
 let layer='planet',churn=true,transitions=0;
 const stream={state:null,async go(state){this.state=state;transitions++;if(churn)layer=layer==='planet'?'ground':'planet';return true;}};
 const bridge=createFlightStreamBridge({site:'a',stream,session:{snapshot:()=>({layer}),predict:()=>({})}});
 assert.equal(await bridge.sync(),false);assert.equal(transitions,8);
 churn=false;assert.equal(await bridge.sync(),true);assert.equal(stream.state.layer,layer);
});
// Actual flight model and world-stream state machine, synthetic scene loader/coordinator.
test('real flight session transitions across the ground band while world scene loads',async()=>{
 const {createWorldStream}=await import('../src/shared/darkengine_world_stream_v1.js');
 const {createFlightSession}=await import('../src/shared/darkengine_flight_session_v1.js');
 const session=createFlightSession({radius:6371000,atmosphere:100000},{position:[0,0,6373100],velocity:[0,0,-1200]});
 let releasePlanet,started;const entered=new Promise(r=>{started=r;});
 const prepared=[],released=[];
 const stream=createWorldStream({
  world:{definition:{planets:[{id:'p',system:'s'}]},at:()=>({systems:[{id:'s',owner:'f'}]})},
  sites:[{id:'a',planet:'p',radius:6371000,latitude:0,longitude:0}],revision:'test',
  createStreamCoordinator:({load})=>({request:load,cancel(){},close(){},snapshot:()=>({})}),
  async load({state,own}){
   prepared.push(state.layer);own(()=>released.push(state.layer));
   if(state.layer==='planet'){started();await new Promise(r=>{releasePlanet=r;});}
   return {layer:state.layer};
  }
 });
 const bridge=createFlightStreamBridge({site:'a',stream,session});
 const task=bridge.sync();await entered;
 session.step(.25);assert.equal(session.snapshot().layer,'ground');
 releasePlanet();assert.equal(await task,true);
 assert.deepEqual(prepared,['planet','ground']);assert.deepEqual(released,['planet']);
 assert.equal(stream.current.layer,'ground');assert.equal(stream.state.layer,'ground');
 stream.dispose();assert.deepEqual(released,['planet','ground']);
});
