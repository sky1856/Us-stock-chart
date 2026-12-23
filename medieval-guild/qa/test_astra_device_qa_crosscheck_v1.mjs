import assert from 'node:assert/strict';
import {createDeviceQaCrosscheck} from '../src/dungeon/astra_device_qa_crosscheck_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
for(let i=0;i<1000;i++){
 const identity={runId:'r',build:'a'.repeat(40),target:'pc',policyId:'p'};
 const manifest={...identity,metrics:[{id:'gpu',expected:100},{id:'fps',expected:100}]};
 const gate=createDeviceQaCrosscheck(manifest);manifest.metrics.length=0;
 const row=id=>({id,expected:100,valid:100,unknown:0,invalid:0,missing:0,rejected:0,coverage:1});
 const a={...identity,metrics:[row('gpu'),row('fps')]};
 const b={...identity,metrics:[row('fps'),row('gpu')]};
 eq(gate.compare(a,b).status,'consistent');eq(gate.compare(a,b).attested,false);
 for(const k of Object.keys(identity))eq(gate.compare(a,{...b,[k]:'wrong'}).status,'invalid');
 const c={...identity,metrics:[{...row('gpu'),valid:90,missing:10,coverage:.9},row('fps')]};
 eq(gate.compare(c,c).status,'consistent-incomplete');eq(gate.compare(a,c).status,'mismatch');
 eq(gate.compare(a,{...b,metrics:[row('gpu'),row('gpu')]}).status,'invalid');
 eq(gate.compare(a,{...b,metrics:[row('gpu')]}).status,'invalid');
 eq(gate.compare(a,{...b,metrics:[{...row('gpu'),coverage:.9},row('fps')]}).status,'invalid');
 eq(gate.compare(a,{...b,metrics:[{...row('gpu'),expected:90,valid:90},row('fps')]}).status,'invalid');
 eq(gate.compare(a,{...b,metrics:[{...row('gpu'),rejected:1},row('fps')]}).status,'mismatch');
}
console.log('ASTRA device crosscheck QA '+checks+' PASS');
