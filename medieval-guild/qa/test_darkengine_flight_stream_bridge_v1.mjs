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
