import assert from 'node:assert/strict';
import {diagnoseDeviceQa} from '../src/dungeon/astra_device_qa_diagnostics_v1.mjs';
let n=0;const eq=(a,b)=>{assert.equal(a,b);n++;};
for(const policy of ['reported-pass','fail','incomplete','invalid','unverified-preview'])
for(const crosscheck of ['consistent','consistent-incomplete','mismatch','invalid'])
for(const coverage of ['complete','incomplete'])
for(const render of ['observed','incomplete'])
for(const source of ['physical-device','synthetic','emulated','unknown']){
 const d=diagnoseDeviceQa({policy,crosscheck,coverage,render,source,attested:true,authorized:true});
 const expected=policy==='invalid'||crosscheck==='invalid'?'invalid':policy==='fail'||crosscheck==='mismatch'?'blocked':policy==='reported-pass'&&crosscheck==='consistent'&&coverage==='complete'&&render==='observed'&&source==='physical-device'?'review-required':'incomplete';
 eq(d.status,expected);eq(d.attested,false);eq(d.authorized,false);eq(Object.isFrozen(d.reasons),true);eq(d.reasons.length===0,expected==='review-required');
 eq(d.reasons.includes('coverage-incomplete'),coverage==='incomplete');eq(d.reasons.includes('render-incomplete'),render==='incomplete');
 eq(d.reasons.includes('capture-report-mismatch'),crosscheck==='mismatch');eq(d.reasons.includes('preview-only'),policy==='unverified-preview');
}
for(const x of [null,{}, {get policy(){throw Error('getter');}}, {policy:'pass'}])eq(diagnoseDeviceQa(x).status,'invalid');
console.log('diagnostics '+n+' PASS');
