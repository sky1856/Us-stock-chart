import test from 'node:test';
import assert from 'node:assert/strict';
import {queryFootPlacement} from '../src/shared/darkengine_flight_foot_placement_v1.js';
const base={target:[2,0,0],hip:[2,5,0],reach:6};
test('flat ground',()=>{const r=queryFootPlacement({...base,heightAt:()=>0});assert.equal(r.status,'valid');assert.equal(r.normal[1],1);});
test('slope rejection',()=>assert.equal(queryFootPlacement({...base,heightAt:x=>x}).status,'steep'));
test('unreachable foot',()=>assert.equal(queryFootPlacement({...base,reach:1,heightAt:()=>0}).status,'unreachable'));
test('missing terrain',()=>assert.equal(queryFootPlacement({...base,heightAt:()=>undefined}).status,'unresolved'));
