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
