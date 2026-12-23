// Differential runner: caller provides exact previous and candidate implementations.
export function runInstanceUploadFastPathChecks(base,next){
 let checks=0;
 const eq=(a,b)=>{checks++;if(JSON.stringify(a)!==JSON.stringify(b))throw new Error('difference '+checks);};
 const throws=f=>{checks++;let ok=false;try{f()}catch{ok=true}if(!ok)throw new Error('expected rejection');};
 let seed=1987521;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 for(let i=0;i<8000;i++){
  const capacity=1+rand(5000),components=1+rand(64);
  const dirty=Array.from({length:rand(200)},()=>rand(capacity));
  const options={capacity,components,dirty,maxGapSlots:rand(20),maxRanges:1+rand(24),singleRange:i%4===0,rangeOverheadComponents:i%5===0?null:rand(2000)};
  eq(next(options),base(options));
  eq(next({...options,singleRange:true}),base({...options,singleRange:true}));
  eq(next({...options,maxRanges:1}),base({...options,maxRanges:1}));
 }
 for(const capacity of [1,1000000])for(const dirty of [[],[0],[capacity-1],[capacity-1,0,0,capacity-1]])for(const overhead of [null,0,1000000000]){
  const options={capacity,components:64,dirty,maxRanges:1,rangeOverheadComponents:overhead};
  eq(next(options),base(options));
 }
 const large={capacity:1000000,components:16,dirty:Array.from({length:1000000},(_,i)=>999999-i),singleRange:true};
 eq(next(large),base(large));
 const sparse=Array(1);throws(()=>next({capacity:1,dirty:sparse}));
 let getterCalls=0;const accessor=[];Object.defineProperty(accessor,'0',{get(){getterCalls++;return 0},enumerable:true});
 throws(()=>next({capacity:1,dirty:accessor}));eq(getterCalls,0);
 for(const dirty of [[-1],[10],[NaN],[1.5],['0'],[Infinity]])throws(()=>next({capacity:10,dirty,singleRange:true}));
 return checks;
}
