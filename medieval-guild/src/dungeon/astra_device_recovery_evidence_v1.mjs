// Host-observed recovery evidence; exact tokens prevent stale completion.
export const MODULE_ID='astra_device_recovery_evidence_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=x=>Number.isSafeInteger(x)&&x>=0;
export function createDeviceRecoveryEvidence({capacity=64,budgetMs=5000}={}){
 if(!int(capacity)||capacity<1||capacity>4096||!int(budgetMs)||budgetMs===0)throw RangeError('configuration');
 const active=new Map(),ids=new Set();let last=-1,completed=0,interrupted=0,timedOut=0,overBudget=0,maxMs=null;
 const valid=t=>int(t)&&t>=last;
 function begin(id,t){
  if(typeof id!=='string'||!id.length||id.length>128||!valid(t)||ids.has(id)||active.size>=capacity)return null;
  const token=Object.freeze({id});active.set(token,{id,start:t});ids.add(id);last=t;return token;
 }
 function finish(token,t,outcome){
  if(!valid(t)||!active.has(token)||!['recovered','timeout'].includes(outcome))return false;
  const p=active.get(token),elapsed=t-p.start;
  if(outcome==='timeout'&&elapsed<budgetMs)return false;
  if(!Number.isSafeInteger(completed+interrupted+timedOut+1))return false;
  active.delete(token);ids.delete(p.id);last=t;
  if(outcome==='timeout')timedOut++;else{completed++;if(elapsed>budgetMs)overBudget++;maxMs=maxMs===null?elapsed:Math.max(maxMs,elapsed);}
  return true;
 }
 function interrupt(t){
  if(!valid(t)||!Number.isSafeInteger(completed+interrupted+timedOut+active.size))return false;
  interrupted+=active.size;active.clear();ids.clear();last=t;return true;
 }
 function snapshot(){return Object.freeze({active:active.size,completed,interrupted,timedOut,overBudget,maxMs,lastTimeMs:last,status:timedOut||overBudget?'failure-observed':active.size||interrupted||!completed?'incomplete':'recovery-observed'});}
 return Object.freeze({begin,finish,interrupt,snapshot});
}
