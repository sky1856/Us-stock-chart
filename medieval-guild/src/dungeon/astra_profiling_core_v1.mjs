// Bounded CPU duration diagnostics; no scheduling or GPU timing.
export function createProfiler({capacity=240,budgetMs=16.667,maxLabels=64,clock=()=>performance.now()}={}) {
  if(!Number.isSafeInteger(capacity)||capacity<1||capacity>10000||!Number.isSafeInteger(maxLabels)||maxLabels<1||maxLabels>256||!Number.isFinite(budgetMs)||budgetMs<=0||typeof clock!=='function')throw new TypeError('invalid configuration');
  const series=new Map();
  function record(label,ms){
    if(typeof label!=='string'||!label.length||label.length>128||!Number.isFinite(ms)||ms<0)throw new TypeError('invalid sample');
    if(!series.has(label)){if(series.size>=maxLabels)throw new RangeError('label limit');series.set(label,{values:new Float64Array(capacity),count:0,next:0});}
    const s=series.get(label);s.values[s.next]=ms;s.next=(s.next+1)%capacity;s.count=Math.min(capacity,s.count+1);
  }
  // Best-effort timing: never replace the callback's result or exception.
  function measure(label,fn){
    let start;
    try { start=clock(); } catch { /* clock unavailable */ }
    try { return fn(); }
    finally {
      try { if(Number.isFinite(start)){const end=clock();if(Number.isFinite(end))record(label,end-start);} }
      catch { /* diagnostics must not interfere with game work */ }
    }
  }
  function snapshot(){
    return Array.from(series,([label,s])=>{
      const a=Array.from(s.values.subarray(0,s.count)).sort((x,y)=>x-y);
      const q=p=>a[Math.ceil(p*a.length)-1];
      return {label,count:a.length,p50:q(.5),p95:q(.95),p99:q(.99),max:a[a.length-1],overBudget:a.filter(x=>x>budgetMs).length};
    });
  }
  return Object.freeze({record,measure,snapshot,reset:()=>series.clear()});
}
