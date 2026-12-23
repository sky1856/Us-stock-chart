import assert from 'node:assert/strict';
import {createDeviceQaSampleCoverage} from '../src/dungeon/astra_device_qa_sample_coverage_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
for(let trial=0;trial<1000;trial++){
 const c=createDeviceQaSampleCoverage({metric:'gpu',runId:'run',first:10,last:109});
 let valid=0,unknown=0,invalid=0,missing=0,rejected=0;
 for(let i=10;i<=109;i++){
  const mode=(i+trial)%7;
  if(mode===0){missing++;continue;}
  const value=mode===1?null:mode===2?NaN:8;
  eq(c.record('run','gpu',i,value),true);
  if(mode===1)unknown++;else if(mode===2)invalid++;else valid++;
  if(mode===3){eq(c.record('run','gpu',i,8),false);rejected++;}
 }
 eq(c.record('other','gpu',109,8),false);rejected++;
 const s=c.close();eq(s.valid,valid);eq(s.unknown,unknown);eq(s.invalid,invalid);eq(s.missing,missing);eq(s.rejected,rejected);eq(s.coverage,valid/100);eq(s.status,'incomplete');eq(s.attested,false);eq(c.record('run','gpu',109,8),false);eq(c.snapshot().rejected,rejected);
}
const c=createDeviceQaSampleCoverage({metric:'fps',runId:'r',first:0,last:1});eq(c.record('r','fps',0,60),true);eq(c.record('r','fps',1,60),true);eq(c.close().status,'complete');
const empty=createDeviceQaSampleCoverage({metric:'fps',runId:'r',first:0,last:1});eq(empty.close().missing,2);
console.log('ASTRA sample coverage QA '+checks+' PASS');
