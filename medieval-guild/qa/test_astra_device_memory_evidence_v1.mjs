import assert from 'node:assert/strict';
import {createDeviceMemoryEvidence} from '../src/dungeon/astra_device_memory_evidence_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
let seed=31;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
for(let trial=0;trial<100;trial++){
 const m=createDeviceMemoryEvidence({metric:'heapBytes',context:'combat'});let cycle=0,known=0,unknown=0,gaps=0,suspect=0,peak=null,first=null,last=null;
 for(let i=0;i<200;i++){
  const step=1+rnd()%3;cycle+=step;if(i)gaps+=step-1;
  const status=['unknown','warming','watch','no-trend','suspect'][rnd()%5],value=status==='unknown'?null:rnd()%100000;
  if(status==='unknown'||status==='warming')unknown++;else known++;
  if(value!==null)peak=peak===null?value:Math.max(peak,value);
  if(status==='suspect'){suspect++;if(first===null)first=cycle;last=cycle;}
  eq(m.record(cycle,'heapBytes','combat',value,status),true);
  const s=m.snapshot();eq(s.known,known);eq(s.unknown,unknown);eq(s.gaps,gaps);eq(s.suspect,suspect);eq(s.peak,peak);eq(s.firstSuspect,first);eq(s.lastSuspect,last);eq(s.coverage,known/(known+unknown+gaps));eq(s.status,suspect?'suspect-observed':unknown||gaps||!known?'incomplete':'no-suspect-observed');
 }
}
const m=createDeviceMemoryEvidence({metric:'heapBytes',context:'combat'});
eq(m.record(0,'heapBytes','combat',100,'suspect'),true);eq(m.record(1,'heapBytes','combat',90,'no-trend'),true);eq(m.snapshot().status,'suspect-observed');eq(m.record(2,'gpuBytes','combat',1,'no-trend'),false);eq(m.record(2,'heapBytes','other',1,'no-trend'),false);eq(m.record(2,'heapBytes','combat',null,'no-trend'),false);eq(m.record(1,'heapBytes','combat',1,'no-trend'),false);eq(m.snapshot().lastCycle,1);
console.log('ASTRA device memory evidence QA '+checks+' PASS');
