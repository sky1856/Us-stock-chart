import assert from 'node:assert/strict';
import {createDeviceQaRenderEvidence} from '../src/dungeon/astra_device_qa_render_evidence_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
for(let i=0;i<1000;i++){
 const a=createDeviceQaRenderEvidence(),g=a.attach(0);
 const k=a.begin(g,10000);eq(a.snapshot().status,'incomplete');eq(a.finish(g,k,10001,true),true);eq(a.snapshot().intervals,0);eq(a.snapshot().status,'incomplete');
 const k2=a.begin(g,10016);a.finish(g,k2,10017,true);eq(a.snapshot().durationMs,16);eq(a.snapshot().status,'observed');
 a.lose(g,10018);a.restore(g,10019);const k3=a.begin(g,10020);eq(a.snapshot().recoveries,0);a.finish(g,k3,10021,false);eq(a.snapshot().lost,true);eq(a.snapshot().recoveries,0);
 const k4=a.begin(g,10022);a.finish(g,k4,10023,true);eq(a.snapshot().recoveries,1);eq(a.snapshot().lost,false);
 a.lose(g,10024);const g2=a.attach(10025);eq(g===g2,false);eq(a.restore(g,10026),false);eq(a.finish(g,k4,10027,true),false);eq(a.snapshot().recoveries,0);eq(a.snapshot().status,'incomplete');eq(a.snapshot().attested,false);
}
for(let i=0;i<1000;i++){
 const a=createDeviceQaRenderEvidence({maxGapMs:1000}),g=a.attach(0);
 const draw=t=>a.finish(g,a.begin(g,t),t,true);
 draw(1);draw(60001);eq(a.snapshot().durationMs,0);eq(a.snapshot().intervals,0);eq(a.snapshot().gapMs,60000);eq(a.snapshot().status,'incomplete');
 draw(60001);eq(a.snapshot().zeroIntervals,1);eq(a.snapshot().intervals,0);
 draw(61001);eq(a.snapshot().durationMs,1000);eq(a.snapshot().intervals,1);
 const k=a.begin(g,61002);eq(a.interrupt(g,61003),true);eq(a.finish(g,k,61004,true),false);
 draw(61005);eq(a.snapshot().durationMs,1000);eq(a.snapshot().breaks,2);eq(a.snapshot().status,'incomplete');
}
console.log('ASTRA render evidence QA '+checks+' PASS');
