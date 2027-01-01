import test from 'node:test';
import assert from 'node:assert/strict';
import {createFlightSurfaceAdapter} from '../src/shared/darkengine_flight_surface_adapter_v1.js';
const adapter=createFlightSurfaceAdapter({id:'a',latitude:0,longitude:0,radius:6371000});
test('body coordinates map to east up south',()=>assert.deepEqual(adapter.project([5,-7,6371010]).local,[5,10,7]));
test('only current ground site receives bounded position',()=>{
 let count=0;const stream={state:{site:'a',layer:'ground'},setView(_,p){count++;assert.deepEqual(p,[5,10,7]);return true;}};
 assert.equal(adapter.apply(stream,{position:[5,-7,6371010]}),true);
 assert.equal(adapter.apply(stream,{position:[200000,0,6371000]}),false);
 stream.target={};assert.equal(adapter.apply(stream,{position:[5,-7,6371010]}),false);
 assert.equal(count,1);
});
