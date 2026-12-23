import assert from 'node:assert/strict';
import {createDeviceQaScenarioRunner} from '../src/dungeon/astra_device_qa_scenario_runner_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
for(let i=0;i<1000;i++){
 const plan=[{id:'warmup',timeoutMs:100},{id:'load',timeoutMs:200}],s=createDeviceQaScenarioRunner(plan);plan[1].timeoutMs=1;
 const a=s.begin(0);eq(!!a,true);eq(s.begin(1),null);eq(s.finish({id:'warmup'},1,'pass','x'),false);
 eq(s.tick(10),false);eq(s.finish(a,9,'pass','x'),false);eq(s.finish(a,99,'pass','x'),true);
 const b=s.begin(100);eq(!!b,true);eq(s.finish(a,101,'pass','x'),false);
 switch(i%5){
 case 0:eq(s.finish(b,299,'pass','x'),true);eq(s.snapshot().state,'completed');break;
 case 1:eq(s.finish(b,300,'pass','x'),true);eq(s.snapshot().records[1].outcome,'timeout');break;
 case 2:eq(s.tick(300),true);eq(s.snapshot().state,'blocked');break;
 case 3:eq(s.cancel(150),true);eq(s.snapshot().state,'cancelled');break;
 case 4:eq(s.finish(b,150,'unknown',null),true);eq(s.snapshot().state,'blocked');break;
 }
 eq(s.finish(b,400,'pass','x'),false);eq(s.begin(400),null);eq(s.snapshot().records.length,2);eq(s.snapshot().attested,false);
}
console.log('ASTRA scenario lifecycle QA '+checks+' PASS');
