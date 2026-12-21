// Matched scenario, device and settings required; host supplies measured frame durations in ms.
export function compareFrameRuns({baseline,candidate,minSamples=60,maxP95Regression=.1,maxP99Regression=.15,maxSlowFractionIncrease=.05,budgetMs=1000/60}){
 const valid=r=>r&&typeof r.key==='string'&&r.key.length>0&&Array.isArray(r.ms)&&r.ms.length<=100000&&Array.from(r.ms).every(v=>Number.isFinite(v)&&v>0&&v<=60000);
 if(!valid(baseline)||!valid(candidate)||!Number.isSafeInteger(minSamples)||minSamples<1||minSamples>100000||![maxP95Regression,maxP99Regression,maxSlowFractionIncrease].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||!Number.isFinite(budgetMs)||budgetMs<=0)throw TypeError('invalid benchmark input');
 if(baseline.key!==candidate.key)return {status:'inconclusive',reason:'scenario-mismatch'};
 if(Math.min(baseline.ms.length,candidate.ms.length)<minSamples)return {status:'inconclusive',reason:'insufficient-samples'};
 const summarize=r=>{
 const s=r.ms.slice().sort((a,b)=>a-b),n=s.length;
 return {p95:s[Math.ceil(.95*n)-1],p99:s[Math.ceil(.99*n)-1],fps:1000/(s.reduce((a,b)=>a+b,0)/n),slowFraction:s.filter(v=>v>budgetMs).length/n};
 };
 const b=summarize(baseline),c=summarize(candidate);
 const checks={p95:c.p95<=b.p95*(1+maxP95Regression),p99:c.p99<=b.p99*(1+maxP99Regression),slowFraction:c.slowFraction<=b.slowFraction+maxSlowFractionIncrease};
 return {status:Object.values(checks).every(Boolean)?'pass':'regression',baseline:b,candidate:c,checks};
}
