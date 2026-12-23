import assert from 'node:assert/strict';
import {guardVisualCap} from '../src/dungeon/astra_cap_transition_v1.mjs';
let checks=0;const ok=x=>{assert.ok(x);checks++};
let p=null;
for(let f=0;f<10000;f++){
 const cap=(f*17)%101,fallback=f%37===0,epoch=Math.floor(f/101);
 const a=guardVisualCap({epoch,frame:f,cap,fallback,previous:p,holdFrames:3,riseStep:2});
 ok(a.cap<=cap&&a.cap>=0);ok(!fallback||a.cap===0);
 if(p&&p.epoch===epoch&&!fallback){ok(a.cap<=p.cap+2);ok(cap>=p.cap||a.cap===cap);}
 else ok(a.cap===0);
 p=a;
}
p=null;const seq=[];
for(let f=0;f<7;f++){p=guardVisualCap({epoch:0,frame:f,cap:100,previous:p,holdFrames:3,riseStep:2});seq.push(p.cap);}
ok(JSON.stringify(seq)===JSON.stringify([0,0,0,2,4,6,8]));
ok(guardVisualCap({epoch:0,frame:9,cap:100,previous:p}).cap===0);
assert.throws(()=>guardVisualCap({epoch:0,frame:0,cap:101}),RangeError);checks++;
console.log('PASS '+checks);

let reads=0;const previous={epoch:1,frame:1,streak:0,get cap(){return ++reads<=2?0:1000}};assert.throws(()=>guardVisualCap({epoch:1,frame:2,cap:10,previous}),RangeError);assert.equal(reads,0);
assert.throws(()=>guardVisualCap({epoch:1,frame:2,cap:10,previous:Object.create({epoch:1,frame:1,cap:0,streak:0})}),RangeError);
assert.throws(()=>guardVisualCap(null),RangeError);assert.throws(()=>guardVisualCap(Object.create({epoch:0,frame:0,cap:100})),RangeError);
const state=guardVisualCap({epoch:0,frame:7,cap:100,previous:p,holdFrames:3,riseStep:2});assert.equal(guardVisualCap({epoch:0,frame:8,cap:100,previous:state,holdFrames:1,riseStep:100}).cap,0);
console.log('PASS input defense and configuration reset');
