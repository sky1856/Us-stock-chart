import assert from 'node:assert/strict';
import {planInstanceUploads} from '../src/dungeon/astra_instance_upload_plan_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};const deep=(a,b)=>{assert.deepEqual(a,b);checks++};const throws=f=>{assert.throws(f);checks++};
const p=(dirty,opts={})=>planInstanceUploads({capacity:100,dirty,...opts});
deep(p([]).ranges,[]);deep(p([5,3,4,5,10]).ranges,[{offset:48,count:48},{offset:160,count:16}]);
deep(p([1,3,9],{maxGapSlots:1}).ranges,[{offset:16,count:48},{offset:144,count:16}]);
deep(p([1,3,9,12],{maxRanges:2}).ranges,[{offset:16,count:48},{offset:144,count:64}]);
deep(p([1,3,9],{singleRange:true}).ranges,[{offset:16,count:144}]);
eq(p([1,3,9],{singleRange:true}).extraSlots,6);
deep(p([0,99],{components:4}).ranges,[{offset:0,count:4},{offset:396,count:4}]);
for(const opts of [{capacity:-1},{capacity:1.5},{components:0},{maxRanges:0},{maxGapSlots:-1},{singleRange:1}])throws(()=>p([],opts));
for(const dirty of [[-1],[100],[1.1],[NaN],[Infinity],Array(1),null])throws(()=>p(dirty));
deep(planInstanceUploads({capacity:0,dirty:[]}).ranges,[]);
for(let seed=0;seed<100;seed++){
 const dirty=Array.from({length:40},(_,i)=>(seed*17+i*i*13+i*7)%100);
 const distinct=[...new Set(dirty)].sort((a,b)=>a-b);
 for(let budget=1;budget<=8;budget++){
  const r=p(dirty,{maxRanges:budget,components:4});
  eq(r.ranges.length<=budget,true);eq(r.dirtySlots,distinct.length);
  let count=0,end=0;
  for(const v of r.ranges){eq(v.offset>=end,true);eq(v.count>0,true);end=v.offset+v.count;eq(end<=400,true);count+=v.count/4}
  eq(count,r.uploadedSlots);eq(r.extraSlots,count-distinct.length);
  for(const s of distinct)eq(r.ranges.some(v=>s*4>=v.offset&&s*4<v.offset+v.count),true);
  // Independent lower bound: split at largest gaps to minimize covered slots.
  const gaps=distinct.slice(1).map((x,i)=>x-distinct[i]-1).sort((a,b)=>b-a);
  const optimal=distinct.at(-1)-distinct[0]+1-gaps.slice(0,budget-1).reduce((a,b)=>a+b,0);
  eq(r.uploadedSlots,optimal);
 }
}
console.log('ASTRA instance upload checks: '+checks);
