import assert from 'node:assert/strict';
import {planInstanceUploads} from '../src/dungeon/astra_instance_upload_plan_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
const p=(dirty,opts={})=>planInstanceUploads({capacity:10,components:4,dirty,...opts});
eq(p([0,2,9],{rangeOverheadComponents:5}).ranges.length,2);
eq(p([0,2,9],{rangeOverheadComponents:4}).ranges.length,3);
eq(p([0,2,9],{rangeOverheadComponents:4,maxRanges:1}).ranges.length,1);
eq(p([0,2,9],{rangeOverheadComponents:100,singleRange:true}).ranges.length,1);
eq(p([],{rangeOverheadComponents:100}).estimatedCostComponents,0);
eq(Object.hasOwn(p([0]),'estimatedCostComponents'),false);
for(const x of [-1,1.2,NaN,Infinity,1000000001,'4']){assert.throws(()=>p([0],{rangeOverheadComponents:x}));checks++;}
// Independent exhaustive oracle: every partition of the dirty slots,
// honoring mandatory joins and the range cap. Lexicographic objective:
// minimize modeled cost, then transferred components.
for(let mask=1;mask<256;mask++){
 const slots=Array.from({length:8},(_,i)=>i).filter(i=>mask&(1<<i));
 for(const gapLimit of [0,1,2])for(const cap of [1,2,4,8])for(const overhead of [0,1,4,5,8,12,25]){
  let bestCost=Infinity,bestVolume=Infinity;
  for(let partition=0;partition<2**(slots.length-1);partition++){
   let count=1,volume=1,valid=true;
   for(let j=1;j<slots.length;j++){
    const gap=slots[j]-slots[j-1]-1;
    if(partition&(1<<(j-1))){if(gap<=gapLimit){valid=false;break;}count++;volume++;}
    else volume+=gap+1;
   }
   if(!valid||count>cap)continue;
   const components=volume*4,cost=components+count*overhead;
   if(cost<bestCost||(cost===bestCost&&components<bestVolume)){bestCost=cost;bestVolume=components;}
  }
  const got=p([...slots,...slots].reverse(),{maxGapSlots:gapLimit,maxRanges:cap,rangeOverheadComponents:overhead});
  eq(got.estimatedCostComponents,bestCost);eq(got.componentsUploaded,bestVolume);
  eq(got.ranges.length<=cap,true);eq(got.dirtySlots,slots.length);
  eq(slots.every(s=>got.ranges.some(r=>s*4>=r.offset&&s*4<r.offset+r.count)),true);
 }
}
console.log('ASTRA instance upload cost QA '+checks+' PASS');
