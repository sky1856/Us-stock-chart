import assert from 'node:assert/strict';
import {createEngineReleaseEvidence} from '../src/dungeon/astra_engine_release_evidence_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
const categories=['code','host','device','independent-review','user-approval'];
for(let trial=0;trial<100;trial++){
 const build='a'.repeat(40),manifest={id:'policy',build,target:'pc-mobile',requirements:categories.map(id=>({id,category:id}))};
 const gate=createEngineReleaseEvidence(manifest);manifest.requirements.length=0;
 for(let mask=0;mask<243;mask++){
  let n=mask;const records=categories.map(id=>{const status=['pass','fail','unknown'][n%3];n=Math.floor(n/3);return {id,status,reference:status==='unknown'?null:'verified-reference'};});
  const evidence={manifestId:'policy',build,target:'pc-mobile',records};const out=gate.evaluate(evidence);
  eq(out.status,records.some(x=>x.status==='fail')?'blocked':records.some(x=>x.status==='unknown')?'incomplete':'reported-complete');
  eq(out.authorized,false);eq(out.attested,false);eq(out.failed.length,records.filter(x=>x.status==='fail').length);eq(out.missing.length,records.filter(x=>x.status==='unknown').length);
  eq(gate.evaluate({...evidence,build:'b'.repeat(40)}).status,'invalid');eq(gate.evaluate({...evidence,records:[...records,records[0]]}).status,'invalid');
 }
 eq(gate.evaluate({manifestId:'policy',build,target:'pc-mobile',records:[]}).status,'incomplete');
}
console.log('ASTRA engine release evidence QA '+checks+' PASS');
