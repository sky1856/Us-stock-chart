import assert from 'node:assert/strict';
import {evaluateVisualTuning as evaluate} from '../src/dungeon/astra_performance_paired_autotune_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const opts={context:'device-A/scene-1',epoch:7,baseline:'safe',cap:80,minPairs:8,minGainMs:.5,maxP95Ms:20,maxBytes:1000,maxVisualError:.05,maxRegressionMs:2};
const pair=(i,extra={})=>({key:'p'+i,context:opts.context,epoch:7,baselineMs:16,candidateMs:14,peakBytes:800,visualError:.01,fault:false,...extra});
const candidate=(id,extra={})=>({id,quality:60,certified:true,pairs:Array.from({length:16},(_,i)=>pair(i)),...extra});
ok(evaluate({...opts,candidates:[candidate('fast')]}).recommendation==='fast');
for(const [reason,extra] of [['uncertified',{certified:false}],['cap',{quality:90}],['insufficient-pairs',{pairs:[pair(0)]}],['context',{pairs:Array.from({length:8},(_,i)=>pair(i,{epoch:8}))}],['fault',{pairs:Array.from({length:8},(_,i)=>pair(i,{fault:i===0}))}],['memory',{pairs:Array.from({length:8},(_,i)=>pair(i,{peakBytes:1001}))}],['visual-error',{pairs:Array.from({length:8},(_,i)=>pair(i,{visualError:.1}))}],['tail-latency',{pairs:Array.from({length:8},(_,i)=>pair(i,{candidateMs:21}))}],['gain',{pairs:Array.from({length:8},(_,i)=>pair(i,{candidateMs:15.9}))}],['regression',{pairs:Array.from({length:32},(_,i)=>pair(i,{candidateMs:i===0?19:14}))}]]){
 const r=evaluate({...opts,candidates:[candidate('bad',extra)]});ok(!r.changed&&r.reports[0].reasons.includes(reason),reason);
}
let seed=448;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(let i=0;i<2000;i++){
 const cs=Array.from({length:4},(_,j)=>candidate('c'+j,{quality:Math.floor(rand()*101),certified:rand()>.1,pairs:Array.from({length:8+Math.floor(rand()*24)},(_,k)=>pair(k,{baselineMs:12+rand()*6,candidateMs:10+rand()*7,peakBytes:Math.floor(rand()*1100),visualError:rand()*.06,fault:rand()<.01}))}));
 const r=evaluate({...opts,candidates:cs});
 ok(JSON.stringify(r)===JSON.stringify(evaluate({...opts,candidates:cs.slice().reverse().map(c=>({...c,pairs:c.pairs.slice().reverse()}))})));
 const eligible=[];
 for(const c of cs){
  const a=c.pairs.map(p=>p.baselineMs).sort((a,b)=>a-b),b=c.pairs.map(p=>p.candidateMs).sort((a,b)=>a-b),d=c.pairs.map(p=>p.baselineMs-p.candidateMs).sort((a,b)=>a-b),n=d.length;
  const p95=b[Math.ceil(n*.95)-1],gain=d[Math.ceil(n*.5)-1],valid=c.certified&&c.quality<=opts.cap&&p95<=opts.maxP95Ms&&p95<=a[Math.ceil(n*.95)-1]&&gain>=opts.minGainMs&&d.filter(v=>v>0).length/n>=.75&&-d[0]<=opts.maxRegressionMs&&c.pairs.every(p=>!p.fault&&p.peakBytes<=opts.maxBytes&&p.visualError<=opts.maxVisualError);
  const report=r.reports.find(x=>x.id===c.id);ok(report.eligible===valid);ok(report.trialP95===p95&&report.medianGain===gain);
  if(valid)eligible.push({id:c.id,quality:c.quality,gain,p95});
 }
 eligible.sort((a,b)=>b.gain-a.gain||a.p95-b.p95||b.quality-a.quality||a.id.localeCompare(b.id));
 ok(r.recommendation===(eligible[0]?.id??opts.baseline));
}
let reads=0;const bad=pair(0);Object.defineProperty(bad,'candidateMs',{get(){reads++;return 1;}});
assert.throws(()=>evaluate({...opts,candidates:[candidate('bad',{pairs:[bad]})]}),RangeError);checks++;ok(reads===0);
assert.throws(()=>evaluate({...opts,candidates:[candidate('bad',{pairs:[pair(0),pair(0)]})]}),RangeError);checks++;
assert.throws(()=>evaluate({...opts,candidates:[candidate('bad'),candidate('bad')]}),RangeError);checks++;
console.log('PASS '+checks+' checks; 2000 randomized A/B candidate sets; guardrails reject uncertified, fault, cap, context, memory, visual and latency regressions');
