// Synthetic one-hour mixed-fault rehearsal, NOT elapsed real time or gameplay.
// Extends #639 duration rehearsal with GPU loss/restore, failed draw, unknown
// sample, over-budget streak, rejected identity and distinct outcomes.
import assert from 'node:assert/strict';
import {createLongSessionMonitor} from '../src/dungeon/astra_long_session_monitor_v1.mjs';
import {createDeviceQaSampleCoverage} from '../src/dungeon/astra_device_qa_sample_coverage_v1.mjs';
import {createDeviceQaRenderEvidence} from '../src/dungeon/astra_device_qa_render_evidence_v1.mjs';
import {createDeviceQaScenarioRunner} from '../src/dungeon/astra_device_qa_scenario_runner_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
const modes=['clean','gpu-loss','draw-fail','unknown','over','wrong-identity'];
const count=3600,step=1000,target=count*step;
for(let trial=0;trial<24;trial++){
 const mode=modes[trial%modes.length],runId='synthetic-'+trial;
 const monitor=createLongSessionMonitor({targetMs:target,maxIntervalMs:step,trackStreaks:true});
 const cover=createDeviceQaSampleCoverage({metric:'frame',runId,first:1,last:count});
 const render=createDeviceQaRenderEvidence({maxGapMs:step});
 const scenario=createDeviceQaScenarioRunner([{id:'mixed-soak',timeoutMs:target+step}]);
 const token=scenario.begin(0),g=render.attach(0);
 eq(render.finish(g,render.begin(g,0),0,true),true);
 let last=0,observed=0,overMs=0,unknownMs=0,faults=0;
 for(let i=1;i<=count;i++){
  const t=i*step;
  if(mode==='gpu-loss'&&i===1200){eq(render.lose(g,t),true);eq(render.begin(g,t),null);last=null;faults++;continue;}
  if(mode==='gpu-loss'&&i===1201)eq(render.restore(g,t),true);
  if(mode==='draw-fail'&&i===1200){eq(render.finish(g,render.begin(g,t),t,false),true);last=null;faults++;continue;}
  eq(render.finish(g,render.begin(g,t),t,true),true);
  if(last!==null){
   const budget=mode==='unknown'&&i===1800?'unknown':mode==='over'&&i>=1000&&i<1010?'over':'within';
   eq(monitor.record(last,t,budget).ok,true);observed+=step;
   if(budget==='over')overMs+=step;if(budget==='unknown')unknownMs+=step;
   if(mode==='wrong-identity'&&i===1800)eq(cover.record('other','frame',i,step),false);
   else eq(cover.record(runId,'frame',i,budget==='unknown'?null:step),true);
  }
  last=t;
 }
 const a=monitor.snapshot(),b=cover.close(),c=render.snapshot();
 eq(a.observedMs,observed);eq(c.durationMs,observed);eq(a.overBudgetMs,overMs);eq(a.unknownBudgetMs,unknownMs);
 eq(c.recoveries,mode==='gpu-loss'?1:0);eq(c.failures,mode==='draw-fail'?1:0);
 eq(a.streaks.longestOverMs,mode==='over'?10000:0);eq(b.attested,false);eq(c.attested,false);
 // Test-only host policy: observed fault/over-budget is failure; missing or
 // unknown evidence is unknown; no status is a device attestation.
 const outcome=faults||overMs?'fail':a.evidenceComplete&&b.status==='complete'&&c.status==='observed'?'pass':'unknown';
 const expected=mode==='clean'?'pass':['gpu-loss','draw-fail','over'].includes(mode)?'fail':'unknown';
 eq(outcome,expected);
 eq(scenario.finish(token,target,outcome,outcome==='unknown'?null:'synthetic-only'),true);
 eq(scenario.snapshot().state,mode==='clean'?'completed':'blocked');eq(scenario.snapshot().attested,false);
 eq(scenario.snapshot().records[0].elapsedMs,target);
}
console.log('ASTRA mixed-fault soak QA '+checks+' PASS; 24 synthetic 1h timelines; no hardware evidence');
