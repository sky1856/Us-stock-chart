import assert from 'node:assert/strict';
import {createDeviceQaPerformanceAlert} from '../src/dungeon/astra_device_qa_performance_alert_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
for(let i=0;i<1000;i++){
 const a=createDeviceQaPerformanceAlert({badCount:3,goodCount:2});
 eq(a.snapshot().status,'unknown');eq(a.record(0,30),true);eq(a.snapshot().status,'watch');
 a.record(1,30);a.record(3,30);eq(a.snapshot().active,false);eq(a.snapshot().gaps,1);
 a.record(4,30);a.record(5,30);eq(a.snapshot().status,'alert');eq(a.snapshot().alerts,1);
 a.record(6,17);a.record(7,null);eq(a.snapshot().status,'unknown');eq(a.snapshot().active,true);
 a.record(8,17);eq(a.snapshot().active,true);a.record(9,17);eq(a.snapshot().active,false);
 a.record(10,30);a.record(11,30);eq(a.record(11,30),false);eq(a.snapshot().status,'unknown');
 a.record(12,30);eq(a.snapshot().active,false);a.record(13,30);a.record(14,30);eq(a.snapshot().alerts,2);
 a.record(15,17);a.record(16,20);a.record(17,17);eq(a.snapshot().active,true);a.record(18,17);eq(a.snapshot().status,'normal');eq(a.snapshot().alerts,2);eq(a.snapshot().attested,false);
}
console.log('ASTRA performance alert QA '+checks+' PASS');
