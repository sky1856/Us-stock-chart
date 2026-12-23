import assert from 'node:assert/strict';
import {evaluateDeviceEvidence} from '../src/dungeon/astra_device_qa_evidence_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
const base={source:'physical-device',durationMs:1000,requiredMs:1000,coverage:1,minCoverage:.9,metrics:[{id:'fps',value:60,limit:30,direction:'min'}]};
for(const source of ['physical-device','emulated','synthetic','unknown'])for(const durationMs of [0,999,1000,1001])for(const coverage of [0,.89,.9,1])for(const value of [null,0,29,30,60])for(const direction of ['min','max']){
 const x={...base,source,durationMs,coverage,metrics:[{...base.metrics[0],value,direction}]};
 const fail=value!==null&&(direction==='min'?value<30:value>30);
 const expected=fail?'fail':source!=='physical-device'||durationMs<1000||coverage<.9||value===null?'incomplete':'reported-pass';
 const out=evaluateDeviceEvidence(x);eq(out.status,expected);eq(out.attested,false);
}
eq(evaluateDeviceEvidence(null).status,'invalid');eq(evaluateDeviceEvidence({...base,metrics:[]}).status,'invalid');eq(evaluateDeviceEvidence({...base,metrics:[base.metrics[0],base.metrics[0]]}).status,'invalid');
let reads=0;eq(evaluateDeviceEvidence({...base,get source(){reads++;return 'physical-device'}}).status,'invalid');eq(reads,0);
const p=new Proxy(Array.from({length:65},(_,i)=>({...base.metrics[0],id:String(i)})),{get(t,k,r){if(k==='length')throw Error('getter');return Reflect.get(t,k,r);}});
eq(evaluateDeviceEvidence({...base,metrics:p}).status,'invalid');
console.log('ASTRA device evidence QA '+checks+' PASS');
