import assert from 'node:assert/strict';
import {previewDeviceQaJson} from '../src/dungeon/astra_device_qa_web_policy_adapter_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
for(let i=0;i<1000;i++){
 const p={id:'p',scenario:'s',device:'d',renderer:'r',minDurationMs:1,minSamples:1,minCoverage:1,metrics:[{id:'fps',unit:'fps',direction:'min',limit:30,required:true}]};
 const e={policyId:'p',scenario:'s',device:'d',renderer:'r',source:'physical-device',durationMs:1,samples:1,coverage:1,metrics:[{id:'fps',unit:'fps',value:60}]};
 const run=(a,b)=>previewDeviceQaJson(JSON.stringify(a),JSON.stringify(b));
 const out=run(p,e);eq(out.status,'unverified-preview');eq(out.attested,false);eq(out.authorized,false);eq(out.source,'unverified-import');
 eq(run(p,{...e,device:'wrong'}).status,'invalid');
 eq(run(p,{...e,metrics:[{id:'fps',value:60}]}).status,'invalid');
 eq(run(p,{...e,metrics:[{id:'fps',unit:'fps',value:10}]}).status,'fail');
 eq(run(p,{...e,metrics:[{id:'fps',unit:'fps',value:null}]}).status,'incomplete');
 eq(previewDeviceQaJson('{',JSON.stringify(e)).status,'invalid');
 eq(previewDeviceQaJson(' '.repeat(262145),JSON.stringify(e)).status,'invalid');
}
console.log('ASTRA web policy preview QA '+checks+' PASS');
