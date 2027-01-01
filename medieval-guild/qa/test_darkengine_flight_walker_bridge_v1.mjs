import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectWalkerTerrain} from '../src/shared/darkengine_flight_walker_bridge_v1.js';
const leg=Object.freeze({foot:Object.freeze({x:0,y:0,z:0}),hip:Object.freeze([0,5,0]),planted:true,error:0});
const walker=Object.freeze({pose:Object.freeze({legs:Object.freeze([leg,leg])}),status:Object.freeze({fault:null})});
test('valid planted feet',()=>assert.equal(inspectWalkerTerrain(walker,()=>0).safe,true));
test('missing terrain fails closed',()=>assert.equal(inspectWalkerTerrain(walker,()=>undefined).safe,false));
test('steep ground rejected',()=>assert.equal(inspectWalkerTerrain(walker,x=>x).safe,false));
test('existing walker fault retained',()=>assert.equal(inspectWalkerTerrain({...walker,status:{fault:'joint travel'}},()=>0).safe,false));
