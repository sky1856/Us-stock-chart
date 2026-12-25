// Sequential change detector for a host-defined binary precursor, not a fault probability.
// Baseline and alternative rates require calibration. No automatic recovery action.
export const MODULE_ID='astra_failure_risk_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const id=x=>Number.isSafeInteger(x)&&x>=0;
export function createFailureRisk({baseline=.01,alternative=.1,threshold=8,minSamples=20}={}){
 if(!Number.isFinite(baseline)||!Number.isFinite(alternative)||baseline<1e-9||alternative>1-1e-9||alternative<=baseline||!Number.isFinite(threshold)||threshold<=0||threshold>1e6||!Number.isSafeInteger(minSamples)||minSamples<1||minSamples>1e6)throw new RangeError('configuration');
 const rise=Math.log(alternative/baseline),fall=Math.log1p(-alternative)-Math.log1p(-baseline);
 let epoch=null,last=null,score=0,samples=0,latched=false;
 function clear(){last=null;score=0;samples=0;latched=false;}
 function reset(){epoch=null;clear();}
 function snapshot(){return Object.freeze({epoch,last,samples,score,latched,status:latched?'alert':samples<minSamples?'warming':score>=threshold/2?'watch':'normal'});}
 function record({epoch:ctx,sequence,signal,valid}={}){
  if(!id(ctx)||!id(sequence)||typeof valid!=='boolean'||(valid&&typeof signal!=='boolean'))return false;
  if(epoch!==null&&(ctx<epoch||(ctx===epoch&&last!==null&&sequence<=last)))return false;
  if(ctx!==epoch||last===null||sequence-last!==1)clear();
  epoch=ctx;last=sequence;
  if(!valid){clear();last=sequence;return false;}
  score=Math.max(0,Math.min(threshold,score+(signal?rise:fall)));
  samples=Math.min(Number.MAX_SAFE_INTEGER,samples+1);
  if(samples>=minSamples&&score>=threshold)latched=true;
  return true;
 }
 return Object.freeze({record,snapshot,reset});
}
