import assert from 'node:assert/strict';
import {planPredictiveStreaming as plan} from '../src/dungeon/astra_predictive_stream_admission_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const demand=(key,extra={})=>({key,state:'missing',required:false,deadlineMs:100,loadMs:20,bytes:100,probability:.8,...extra});
const opts={horizonMs:100,budgetBytes:400,minProbability:.25};
const sample=[demand('req',{required:true,deadlineMs:20}),demand('a',{deadlineMs:40}),demand('b',{deadlineMs:60}),demand('c',{state:'inflight'}),demand('d',{state:'resident'}),demand('e',{probability:.1})];
const example=plan({...opts,demands:sample});
ok(example.requests.map(d=>d.key).join(',')==='req,a,b');ok(example.covered.length===2);ok(example.deferred[0].reason==='low-confidence');ok(example.estimatedMs===60&&example.estimatedBytes===300);
const over=plan({...opts,budgetBytes:0,demands:[demand('req',{required:true}),demand('a')]});
ok(over.requiredOverload&&over.requests.length===1&&over.requests[0].required);ok(over.deferred[0].reason==='required-overload');
const deadline=plan({...opts,demands:[demand('a',{probability:1,deadlineMs:50,loadMs:40}),demand('b',{deadlineMs:30,loadMs:20})]});
ok(deadline.requests.length===1&&deadline.requests[0].key==='a');
let seed=203;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(let i=0;i<3000;i++){
 const demands=Array.from({length:1+Math.floor(rand()*24)},(_,j)=>demand('j'+j,{state:['missing','missing','missing','inflight','resident'][Math.floor(rand()*5)],required:rand()<.2,deadlineMs:Math.floor(rand()*300),loadMs:1+Math.floor(rand()*60),bytes:Math.floor(rand()*600),probability:rand()}));
 const o={demands,horizonMs:Math.floor(rand()*400),budgetBytes:Math.floor(rand()*5000),minProbability:rand()*.5};
 const a=plan(o),by=new Map(demands.map(d=>[d.key,d]));
 ok(JSON.stringify(a)===JSON.stringify(plan({...o,demands:demands.slice().reverse()})),'order independence');
 const req=demands.filter(d=>d.required&&d.state==='missing'),cov=demands.filter(d=>d.state!=='missing');
 ok(a.requests.filter(d=>d.required).length===req.length);
 ok(a.covered.length===cov.length);ok(new Set([...a.requests,...a.covered,...a.deferred].map(d=>d.key)).size===demands.length);
 ok(a.requests.length+a.covered.length+a.deferred.length===demands.length);
 let time=0,bytes=0,optionalSeen=false,late=0;
 for(const r of a.requests){const d=by.get(r.key);time+=d.loadMs;bytes+=d.bytes;ok(r.finishMs===time&&r.required===d.required&&d.state==='missing');if(!r.required){optionalSeen=true;ok(d.probability>=o.minProbability&&time<=d.deadlineMs&&time<=o.horizonMs);}else{ok(!optionalSeen);if(time>d.deadlineMs)late++;}}
 ok(a.estimatedMs===time&&a.estimatedBytes===bytes&&a.missedRequired===late);
 if(a.requiredOverload)ok(!optionalSeen);else ok(time<=o.horizonMs&&bytes<=o.budgetBytes);
 // Every admitted optional request can be added in rank order without
 // making any already admitted EDF deadline infeasible.
 const admitted=a.requests.filter(r=>!r.required).map(r=>by.get(r.key));
 const baseTime=req.reduce((s,d)=>s+d.loadMs,0);
 let end=baseTime;for(const d of admitted){end+=d.loadMs;ok(end<=d.deadlineMs);}
}
let reads=0;const evil=demand('x');Object.defineProperty(evil,'bytes',{get(){reads++;return 1;}});
assert.throws(()=>plan({...opts,demands:[evil]}),RangeError);checks++;ok(reads===0);
assert.throws(()=>plan({...opts,demands:[demand('x'),demand('x')]}),RangeError);checks++;
assert.throws(()=>plan({...opts,demands:[demand('x',{loadMs:0})]}),RangeError);checks++;
assert.throws(()=>plan({...opts,demands:new Array(1)}),RangeError);checks++;
console.log('PASS '+checks+' checks; 3000 randomized demand scenarios; example 3 requests, 2 already resident/inflight, 1 deferred');
