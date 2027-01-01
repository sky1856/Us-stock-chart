import test from 'node:test';
import assert from 'node:assert/strict';
import {createHangarSession} from '../src/shared/darkengine_flight_hangar_v1.js';
const make=()=>createHangarSession({vehicleId:'ship',pilotId:'pilot'});
const o={speed:0,distance:1,grounded:true,pilotId:'pilot',doorOpen:true,clearance:true};
test('full lifecycle',()=>{const h=make();for(const [a,b] of [['board',o],['depart',o],['departed',{outside:true}],['return',o],['park',{...o,inside:true}],['exit',o]])assert.equal(h.command(a,b),true);assert.equal(h.state.aboard,false);assert.equal(h.state.revision,6);});
test('wrong pilot and motion rejected',()=>{const h=make();assert.equal(h.command('board',{...o,pilotId:'other'}),false);assert.equal(h.command('board',{...o,speed:1}),false);assert.equal(h.state.revision,0);});
test('door and clearance interlock',()=>{const h=make();h.command('board',o);assert.equal(h.command('depart',{...o,doorOpen:false}),false);assert.equal(h.command('depart',{...o,clearance:false}),false);});
test('cannot skip states',()=>{const h=make();assert.equal(h.command('departed',{outside:true}),false);assert.equal(h.command('park',{...o,inside:true}),false);});
