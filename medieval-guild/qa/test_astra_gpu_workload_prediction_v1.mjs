import assert from 'node:assert/strict';
import {createGpuWorkloadPrediction} from '../src/dungeon/astra_gpu_workload_prediction_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};const ok=v=>{assert.ok(v);checks++};const throws=f=>{assert.throws(f);checks++};
const rec=(p,frame,gpuMs,context=0,valid=true)=>p.record({context,frame,gpuMs,valid});
for(const o of [{alpha:0},{beta:2},{window:3},{minSamples:33},{budgetMs:0},{maxMs:Infinity}])throws(()=>createGpuWorkloadPrediction(o));
const p=createGpuWorkloadPrediction({minSamples:4,budgetMs:10});eq(p.forecast(),null);
for(let i=0;i<4;i++)eq(rec(p,i,8),true);
eq(p.forecast().estimateMs,8);eq(p.forecast().overBudgetRisk,false);
eq(rec(p,4,20),true);eq(p.forecast().overBudgetRisk,true);ok(p.forecast().marginMs>0);
eq(rec(p,4,0),false);eq(p.snapshot().frame,4);
eq(rec(p,7,7),true);eq(p.forecast(),null);eq(p.snapshot().samples,1);
eq(rec(p,8,8,0,false),false);eq(p.forecast(),null);eq(rec(p,8,8),false);
eq(rec(p,0,5,1),true);eq(rec(p,9,9,0),false);eq(p.snapshot().context,1);
eq(rec(p,1,NaN,1),false);eq(p.forecast(),null);p.reset();eq(p.snapshot().context,null);
for(let s=0;s<100;s++){
 const q=createGpuWorkloadPrediction({window:16,minSamples:4,maxMs:100,budgetMs:16});
 for(let i=0;i<100;i++){const value=(i*17+s*11)%101;eq(rec(q,i,value),true);const f=q.forecast();if(i>=3){ok(f.estimateMs>=0&&f.estimateMs<=100);ok(f.upperEstimateMs>=f.estimateMs&&f.upperEstimateMs<=100);eq(f.nextFrame,i+1);}else eq(f,null);ok(q.snapshot().errorCount<=16);}
}
console.log('ASTRA GPU workload checks: '+checks);
