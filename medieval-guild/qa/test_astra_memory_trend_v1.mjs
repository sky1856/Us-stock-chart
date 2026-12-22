import assert from 'node:assert/strict';
import {createMemoryTrend} from '../src/dungeon/astra_memory_trend_v1.mjs';
let checks=0;
const eq=(a,b)=>{assert.equal(a,b);checks++};
const deep=(a,b)=>{assert.deepEqual(a,b);checks++};
const throws=f=>{assert.throws(f);checks++};
const run=(blocks,opts={})=>{
 const d=createMemoryTrend({blockSize:3,minGrowth:5,requiredGrowthBlocks:3,...opts});
 let c=0;for(const block of blocks)for(const x of block)d.record(c++,x);return d;
};
const flat=x=>[x,x,x];
eq(run([flat(10),flat(15),flat(20),flat(25)]).snapshot().status,'suspect');
eq(run([flat(10),flat(100),flat(100),flat(100)]).snapshot().status,'no-trend');
eq(run([flat(10),flat(15),flat(20)]).snapshot().status,'watch');
eq(run([flat(10),flat(15),flat(20),flat(25),flat(9)]).snapshot().status,'no-trend');
eq(run([[10,10,999],[10,999,10],[999,10,10],[10,10,999]]).snapshot().status,'no-trend');
eq(run([flat(10),flat(14),flat(18),flat(22)]).snapshot().status,'no-trend');
eq(run([flat(10)]).snapshot().status,'warming');
const d=run([flat(10),flat(15)]);
const before=d.snapshot();
for(const args of [[5,20],[6,-1],[6,NaN],[6,Infinity],[6,1.5],[6,Number.MAX_SAFE_INTEGER+1],[-1,5],[7.1,5]]){
 eq(d.record(...args).ok,false);deep(d.snapshot(),before);
}
eq(d.record(9,100).gap,true);eq(d.snapshot().status,'warming');eq(d.snapshot().pendingSamples,1);
eq(d.reset().lastCycle,null);eq(d.snapshot().completedBlocks,0);
for(const opt of [{blockSize:2},{blockSize:32},{blockSize:4},{minGrowth:0},{requiredGrowthBlocks:1},{requiredGrowthBlocks:11}])throws(()=>createMemoryTrend(opt));
const max=Number.MAX_SAFE_INTEGER;eq(run([flat(max-15),flat(max-10),flat(max-5),flat(max)]).snapshot().status,'suspect');
for(let seed=0;seed<100;seed++){
 const base=100+seed;
 eq(run(Array.from({length:8},(_,i)=>[base+i*5,base+i*5,base+i*5+1000])).snapshot().status,'suspect');
 eq(run(Array.from({length:8},(_,i)=>[base,base,base+(i%2)*1000])).snapshot().status,'no-trend');
}
const long=createMemoryTrend();for(let i=0;i<10000;i++)long.record(i,10);eq(long.snapshot().pendingSamples,0);eq(long.snapshot().completedBlocks,2000);eq(long.snapshot().status,'no-trend');
console.log('ASTRA memory trend checks: '+checks);
