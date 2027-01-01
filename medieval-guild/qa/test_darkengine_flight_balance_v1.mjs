import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnoseBalance} from '../src/shared/darkengine_flight_balance_v1.js';
const base={contacts:[[-2,-1],[2,-1],[2,1],[-2,1]],center:[0,0],height:10,gravity:10};
test('stationary stable',()=>assert.equal(diagnoseBalance({...base,velocity:[0,0]}).dynamicStable,true));
test('moving COM needs step despite static stability',()=>{const r=diagnoseBalance({...base,velocity:[3,0]});assert.equal(r.staticStable,true);assert.equal(r.requiresStep,true);assert.deepEqual(r.capture,[3,0]);});
test('gravity changes capture distance',()=>assert.equal(diagnoseBalance({...base,gravity:40,velocity:[3,0]}).dynamicStable,true));
test('invalid height',()=>assert.throws(()=>diagnoseBalance({...base,height:0,velocity:[0,0]})));
