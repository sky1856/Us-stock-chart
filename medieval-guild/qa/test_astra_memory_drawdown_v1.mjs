import assert from 'node:assert/strict';
import {createMemoryTrend} from '../src/dungeon/astra_memory_trend_v1.mjs';
let checks=0;
const eq=(a,b)=>{assert.equal(a,b);checks++;};
const deep=(a,b)=>{assert.deepEqual(a,b);checks++;};
const throws=f=>{assert.throws(f,RangeError);checks++;};
const opts={blockSize:3,minGrowth:5,requiredGrowthBlocks:3,window:{blockCount:7,minNetGrowth:12,minRises:3,maxDrawdown:2}};
function run(values,options=opts){const d=createMemoryTrend(options);let c=0;for(const v of values)for(let j=0;j<3;j++)d.record(c++,v);return d;}
const noisy=[100,104,103,108,107,111,112];
const strict={...opts,window:{blockCount:7,minNetGrowth:12,minRises:3}};
const d=run(noisy);eq(d.snapshot().window.status,'suspect');eq(d.snapshot().window.maxObservedDrawdown,1);
eq(run(noisy,strict).snapshot().window.status,'no-trend');
eq(Object.hasOwn(run(noisy,strict).snapshot().window,'maxObservedDrawdown'),false);
eq(run(noisy,{...opts,window:{...opts.window,maxDrawdown:0}}).snapshot().window.status,'no-trend');
eq(run([100,104,102,108,106,111,112]).snapshot().window.status,'suspect');
eq(run([100,104,101,108,107,111,112]).snapshot().window.status,'no-trend');
const consecutive=[100,108,106,104,109,111,112];
eq(run(consecutive).snapshot().window.maxObservedDrawdown,4);
eq(run(consecutive).snapshot().window.status,'no-trend');
eq(run([100,102,100,102,100,102,100]).snapshot().window.status,'no-trend');
eq(run([100,100,100,100,100,100,200]).snapshot().window.status,'no-trend');
eq(run([100,104,103]).snapshot().window.status,'warming');
eq(d.record(20,1).ok,false);eq(d.snapshot().window.status,'suspect');
eq(d.record(23,100).gap,true);eq(d.snapshot().window.status,'warming');eq(d.snapshot().window.maxObservedDrawdown,0);eq(d.reset().window.blocks,0);
for(const v of [-1,1.5,NaN,Infinity,null,Number.MAX_SAFE_INTEGER+1])throws(()=>createMemoryTrend({...opts,window:{...opts.window,maxDrawdown:v}}));
const max=Number.MAX_SAFE_INTEGER;
eq(run(noisy.map(v=>max-112+v)).snapshot().window.status,'suspect');
const huge=run([max,0,max,0,max,0,max],{...opts,window:{...opts.window,maxDrawdown:max}});
eq(huge.snapshot().window.maxObservedDrawdown,max);eq(huge.snapshot().window.status,'no-trend');
const rolling=run(noisy.concat([112,112,112,112,112,112,112]));eq(rolling.snapshot().window.status,'no-trend');eq(rolling.snapshot().window.maxObservedDrawdown,0);
let seed=619;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const n=k=>Math.floor(rand()*k);
for(let trial=0;trial<400;trial++){
 const blockCount=3+n(30),minRises=2+n(blockCount-2),minNetGrowth=1+n(25),maxDrawdown=n(15);
 const o={...opts,window:{blockCount,minRises,minNetGrowth,maxDrawdown}};
 const det=createMemoryTrend(o),legacy=createMemoryTrend({...opts,window:{blockCount,minRises,minNetGrowth}}),history=[];let cycle=0,value=100;
 for(let i=0;i<70;i++){
  value=Math.max(0,value+n(14)-5);
  for(const v of [value,value,value+1000]){det.record(cycle,v);legacy.record(cycle++,v);}
  history.push(value);const a=history.slice(-blockCount),net=a.length>1?a.at(-1)-a[0]:null;
  let dd=0,rises=0,declines=0;
  for(let j=1;j<a.length;j++){
   if(a[j]>a[j-1])rises++;if(a[j]<a[j-1])declines++;
   for(let k=0;k<j;k++)dd=Math.max(dd,a[k]-a[j]);
  }
  const status=a.length<blockCount?'warming':dd<=maxDrawdown&&rises>=minRises&&net>=minNetGrowth?'suspect':'no-trend';
  const got=det.snapshot(),prev=legacy.snapshot();
  deep(got.window,{status,blocks:a.length,rises,declines,netGrowth:net,maxObservedDrawdown:dd});
  const {window:w,...basic}=got;const {window:z,...oldBasic}=prev;deep(basic,oldBasic);
 }
}
console.log('ASTRA memory drawdown QA '+checks+' PASS; 28000 randomized rolling windows; exact pairwise oracle');
