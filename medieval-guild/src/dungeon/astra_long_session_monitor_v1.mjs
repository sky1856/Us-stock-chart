// Host supplies non-overlapping observed intervals in integer monotonic milliseconds.
// No inference across gaps, no device attestation or commercial readiness decision.
export const MODULE_ID='astra_long_session_monitor_v1';
export const MODULE_VERSION='1.1.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const MAX=Number.MAX_SAFE_INTEGER;
const int=(x,min=0)=>Number.isSafeInteger(x)&&x>=min;
export function createLongSessionMonitor({targetMs=3600000,maxIntervalMs=10000,trackStreaks=false}={}){
 if(typeof trackStreaks!=='boolean'||!int(targetMs,1)||!int(maxIntervalMs,1))throw new RangeError('invalid configuration');
 let first=null,last=null,observed=0,gap=0,overBudget=0,faults=0,unknown=0,invalid=0,intervals=0;
 let streakKind=null,streakMs=0,longestOverMs=0,longestWithinMs=0;
 const inc=n=>Math.min(MAX,n+1);
 function snapshot(){
  const span=first===null?0:last-first;
  return Object.freeze({spanMs:span,observedMs:observed,gapMs:gap,overBudgetMs:overBudget,
   unknownBudgetMs:unknown,faultCount:faults,invalidCount:invalid,intervalCount:intervals,
   coverage:span===0?0:observed/span,
   durationMet:observed>=targetMs,
   evidenceComplete:observed>=targetMs&&gap===0&&unknown===0&&invalid===0,
   lastEndMs:last,...(trackStreaks?{streaks:Object.freeze({kind:streakKind,durationMs:streakMs,longestOverMs,longestWithinMs})}:{})});
 }
 function reject(reason){invalid=inc(invalid);streakKind=null;streakMs=0;return Object.freeze({ok:false,reason,...snapshot()});}
 function record(start,end,budget,faultCount=0){
  if(!int(start)||!int(end)||end<=start||end-start>maxIntervalMs||
    (budget!=='within'&&budget!=='over'&&budget!=='unknown')||!int(faultCount))return reject('invalid-interval');
  if(last!==null&&start<last)return reject('overlap-or-out-of-order');
  if(faultCount>MAX-faults)return reject('fault-count-overflow');
  if(first===null)first=start;
  if(last!==null)gap+=start-last;
  const duration=end-start;
  if(trackStreaks){
   if(budget==='unknown'){streakKind=null;streakMs=0;}
   else{
    streakMs=last===start&&streakKind===budget?streakMs+duration:duration;
    streakKind=budget;
    if(budget==='over')longestOverMs=Math.max(longestOverMs,streakMs);
    else longestWithinMs=Math.max(longestWithinMs,streakMs);
   }
  }
  observed+=duration;last=end;
  if(budget==='over')overBudget+=duration;
  if(budget==='unknown')unknown+=duration;
  faults+=faultCount;intervals=inc(intervals);
  return Object.freeze({ok:true,...snapshot()});
 }
 return Object.freeze({record,snapshot});
}
