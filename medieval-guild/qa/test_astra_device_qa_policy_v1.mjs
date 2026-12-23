import assert from 'node:assert/strict';
import {createDeviceQaPolicy} from '../src/dungeon/astra_device_qa_policy_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
const policy={id:'p1',scenario:'combat',device:'pc1',renderer:'webgl2',minDurationMs:1000,minSamples:100,minCoverage:.9,metrics:[{id:'fps',unit:'fps',direction:'min',limit:30,required:true},{id:'gpu',unit:'ms',direction:'max',limit:20,required:false}]};
const gate=createDeviceQaPolicy(policy);
const base={policyId:'p1',scenario:'combat',device:'pc1',renderer:'webgl2',source:'physical-device',durationMs:1000,samples:100,coverage:1,metrics:[{id:'fps',unit:'fps',value:60}]};
policy.metrics[0].limit=999;policy.minDurationMs=99999;eq(gate.evaluate(base).status,'reported-pass');
for(const source of ['physical-device','emulated','synthetic','unknown'])for(const durationMs of [0,999,1000])for(const samples of [0,99,100])for(const coverage of [0,.89,.9,1])for(const fps of [null,0,29,30,60])for(const gpu of [null,10,21]){
 const e={...base,source,durationMs,samples,coverage,metrics:[{id:'fps',unit:'fps',value:fps},{id:'gpu',unit:'ms',value:gpu}]};
 const expected=(fps!==null&&fps<30)||gpu===21?'fail':source!=='physical-device'||durationMs<1000||samples<100||coverage<.9||fps===null?'incomplete':'reported-pass';
 eq(gate.evaluate(e).status,expected);eq(gate.evaluate(e).attested,false);
}
for(const k of ['policyId','scenario','device','renderer'])eq(gate.evaluate({...base,[k]:'wrong'}).status,'invalid');
eq(gate.evaluate({...base,metrics:[{id:'placeholder',unit:'fps',value:0}]}).status,'invalid');
eq(gate.evaluate({...base,metrics:[{id:'fps',unit:'ms',value:60}]}).status,'invalid');
eq(gate.evaluate({...base,metrics:[base.metrics[0],base.metrics[0]]}).status,'invalid');
eq(gate.evaluate({...base,metrics:[{id:'gpu',unit:'ms',value:10}]}).status,'incomplete');
eq(gate.evaluate({...base,requiredMs:1,minCoverage:0,metrics:[{id:'fps',unit:'fps',value:1,limit:0}]}).status,'fail');
console.log('ASTRA device policy QA '+checks+' PASS');
