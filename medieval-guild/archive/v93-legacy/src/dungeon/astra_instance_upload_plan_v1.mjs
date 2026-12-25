// Pure upload planner. Host owns dirty tracking, buffer layout, visibility and GPU calls.
// Ranges are in attribute components, not bytes. All gap elements must contain valid data.
export const MODULE_ID='astra_instance_upload_plan_v1';
export const MODULE_VERSION='1.1.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function planInstanceUploads({capacity,components=16,dirty,maxGapSlots=0,maxRanges=16,singleRange=false,rangeOverheadComponents=null}={}){
 if(!integer(capacity,0,1000000)||!integer(components,1,64)||!integer(maxGapSlots,0,1000000)||!integer(maxRanges,1,1024)||typeof singleRange!=='boolean'||!Array.isArray(dirty)||dirty.length>1000000)throw new RangeError('invalid configuration');
 if(rangeOverheadComponents!==null&&!integer(rangeOverheadComponents,0,1000000000))throw new RangeError('invalid range overhead');
 const slots=new Set();let lo=Infinity,hi=-Infinity;
 for(let i=0;i<dirty.length;i++){
  const d=Object.getOwnPropertyDescriptor(dirty,String(i));
  if(!d||!Object.hasOwn(d,'value')||!integer(d.value,0,capacity-1))throw new RangeError('invalid dirty slot');
  const slot=d.value;slots.add(slot);lo=Math.min(lo,slot);hi=Math.max(hi,slot);
 }
 const limit=singleRange?1:maxRanges;
 // A single range always spans the distinct minimum/maximum dirty slot.
 if(limit===1){
  const uploadedSlots=slots.size?hi-lo+1:0;
  const ranges=slots.size?[Object.freeze({offset:lo*components,count:uploadedSlots*components})]:[];
  return Object.freeze({ranges:Object.freeze(ranges),dirtySlots:slots.size,uploadedSlots,extraSlots:uploadedSlots-slots.size,componentsUploaded:uploadedSlots*components,...(rangeOverheadComponents===null?{}:{estimatedCostComponents:uploadedSlots*components+ranges.length*rangeOverheadComponents})});
 }
 const sorted=[...slots].sort((a,b)=>a-b), runs=[];
 for(const slot of sorted){
  const tail=runs[runs.length-1];
  if(tail&&slot-tail.end-1<=maxGapSlots)tail.end=slot;
  else runs.push({start:slot,end:slot});
 }
 // If range budget is exceeded, merge across the smallest gaps first.
 // Tie-break by earlier range index; this minimizes additional uploaded slots
 // for a fixed number of ranges, given the initial maxGapSlots policy.
 const gaps=runs.slice(1).map((r,i)=>({i,gap:r.start-runs[i].end-1}));

 // For a calibrated linear model, each joined gap costs gap*components
 // and removes one range overhead. Include strictly beneficial joins first;
 // ties retain lower transfer volume unless forced by the range limit.
 const forced=Math.max(0,runs.length-limit);
 const joins=new Set();
 if(rangeOverheadComponents!==null)for(const g of gaps)if(g.gap*components<rangeOverheadComponents)joins.add(g.i);
 // If cost-beneficial joins already meet the cap, no gap ordering is needed.
 if(joins.size<forced){
  gaps.sort((a,b)=>a.gap-b.gap||a.i-b.i);
  for(let i=0;i<forced;i++)joins.add(gaps[i].i);
 }
 const merged=[];
 for(let i=0;i<runs.length;i++){
  if(i&&joins.has(i-1))merged[merged.length-1].end=runs[i].end;
  else merged.push({...runs[i]});
 }
 let uploadedSlots=0;
 const ranges=merged.map(r=>{const count=r.end-r.start+1;uploadedSlots+=count;return Object.freeze({offset:r.start*components,count:count*components})});
 return Object.freeze({ranges:Object.freeze(ranges),dirtySlots:slots.size,uploadedSlots,extraSlots:uploadedSlots-slots.size,componentsUploaded:uploadedSlots*components,...(rangeOverheadComponents===null?{}:{estimatedCostComponents:uploadedSlots*components+ranges.length*rangeOverheadComponents})});
}
