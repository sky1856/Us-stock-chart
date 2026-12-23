import assert from 'node:assert/strict';
import {createMemoryTrend} from '../src/dungeon/astra_memory_trend_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};
const opts={blockSize:3,minGrowth:5,requiredGrowthBlocks:3,window:{blockCount:7,minNetGrowth:12,minRises:3}};
function run(values,options=opts){const x=createMemoryTrend(options);let c=0;for(const v of values)for(let j=0;j<3;j++)x.record(c++,v);return x;}
const staircase=run([100,100,104,104,108,108,112]);eq(staircase.snapshot().status,'no-trend');eq(staircase.snapshot().window.status,'suspect');eq(staircase.snapshot().window.rises,3);eq(staircase.snapshot().window.netGrowth,12);
eq(run([100,100,100,100,100,100,200]).snapshot().window.status,'no-trend');
eq(run([100,104,103,108,107,111,112]).snapshot().window.status,'no-trend');
eq(run([100,101,102,103,104,105,106]).snapshot().window.status,'no-trend');
eq(run([100,104,108,112]).snapshot().window.status,'warming');
eq(run([100,100,104,104,108,108,112,112,112,112,112,112,112]).snapshot().window.status,'no-trend');
const x=run([100,100,104,104,108,108,112]);eq(x.record(20,1).ok,false);eq(x.snapshot().window.status,'suspect');
eq(x.record(23,100).gap,true);eq(x.snapshot().window.status,'warming');eq(x.snapshot().window.blocks,0);
eq(x.reset().window.blocks,0);eq(x.snapshot().window.netGrowth,null);
eq(Object.hasOwn(run([1,2],{blockSize:3}).snapshot(),'window'),false);
for(const window of [{blockCount:2,minNetGrowth:1,minRises:2},{blockCount:33,minNetGrowth:1,minRises:2},{blockCount:7,minNetGrowth:0,minRises:3},{blockCount:7,minNetGrowth:1,minRises:1},{blockCount:7,minNetGrowth:1,minRises:7}]){
 assert.throws(()=>createMemoryTrend({...opts,window}));checks++;
}
const max=Number.MAX_SAFE_INTEGER;eq(run([max-12,max-12,max-8,max-8,max-4,max-4,max]).snapshot().window.status,'suspect');
let seed=123456;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
for(let trial=0;trial<100;trial++){
 const detector=createMemoryTrend(opts),history=[];let cycle=0;
 for(let b=0;b<100;b++){
  const value=rand()%1000;
  for(let j=0;j<3;j++)detector.record(cycle++,j===2?value+10000:value);
  history.push(value);const recent=history.slice(-7);
  const rises=recent.slice(1).filter((v,i)=>v>recent[i]).length;
  const declines=recent.slice(1).filter((v,i)=>v<recent[i]).length;
  const net=recent.length>1?recent.at(-1)-recent[0]:null;
  const expected=recent.length<7?'warming':declines===0&&rises>=3&&net>=12?'suspect':'no-trend';
  const got=detector.snapshot().window;
  eq(got.blocks,recent.length);eq(got.status,expected);eq(got.rises,rises);eq(got.declines,declines);eq(got.netGrowth,net);
 }
}
console.log('ASTRA memory window QA '+checks+' PASS');
