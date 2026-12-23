// Synthetic host rehearsal, never hardware evidence. Resolve exact pins externally.
export const PINS=Object.freeze([
 ['astra_device_qa_scenario_runner_v1','e1e4951b087463ad45e75d46c91e419a8dd10f52','9892edf84caa183be9a1ed00c55ed88d15bf4969','createDeviceQaScenarioRunner'],
 ['astra_device_qa_render_evidence_v1','0eedaf25c494435d9a276762bab0b23983f379a4','915109f9a9b03cc837d9cfc2d904c7e4de5ea27b','createDeviceQaRenderEvidence'],
 ['astra_long_session_monitor_v1','c012e247ad3ca82d6c2197c69db87119206ac003','e156616c47278243c1bcb528ab8e436eb531de4c','createLongSessionMonitor'],
 ['astra_device_qa_sample_coverage_v1','62dbe0dfc4cddf29e61a7ba18093c975a46d9a7e','dcac6e63ea11e62bf1a14a7cf5d78cf97a8ca6f9','createDeviceQaSampleCoverage']
].map(([file,head,blob,name])=>Object.freeze({path:'medieval-guild/src/dungeon/'+file+'.mjs',head,blob,name})));
export function rehearse(scenario,render,monitor,coverage){
 let checks=0;const eq=(a,b)=>{if(!Object.is(a,b))throw Error(String(a)+' != '+String(b));checks++;};
 for(let trial=0;trial<100;trial++){
  const gap=trial%2===1, count=3600, step=1000, target=count*step;
  const s=scenario([{id:'soak',timeoutMs:target+10000}]),r=render({maxGapMs:step}),m=monitor({targetMs:target,maxIntervalMs:step}),c=coverage({metric:'render',runId:'r',first:1,last:count});
  const token=s.begin(0),g=r.attach(0);r.finish(g,r.begin(g,0),0,true);
  let prev=0;
  for(let i=1;i<=count;i++){
   const t=i*step;
   if(gap&&i===1800){r.interrupt(g,t);prev=null;continue;}
   eq(r.finish(g,r.begin(g,t),t,true),true);
   if(prev!==null){eq(m.record(prev,t,'within').ok,true);eq(c.record('r','render',i,step),true);}
   prev=t;
  }
  const a=r.snapshot(),b=m.snapshot(),d=c.close();
  eq(a.durationMs,b.observedMs);eq(b.observedMs,gap?target-2000:target);eq(d.valid,gap?count-2:count);
  eq(b.durationMet,!gap);eq(d.status,gap?'incomplete':'complete');eq(a.attested,false);
  const complete=b.evidenceComplete&&d.status==='complete'&&a.status==='observed';
  eq(complete,!gap);eq(s.finish(token,target,complete?'pass':'unknown',complete?'synthetic-rehearsal':null),true);
  eq(s.snapshot().state,gap?'blocked':'completed');eq(s.snapshot().records[0].elapsedMs,target);eq(s.snapshot().attested,false);
 }
 return checks;
}
