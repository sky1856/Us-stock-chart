// Fixed expected sequence range per metric; host supplies genuine capture identity.
export const MODULE_ID='astra_device_qa_sample_coverage_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=x=>Number.isSafeInteger(x)&&x>=0;
const str=x=>typeof x==='string'&&x.length>0&&x.length<=128;
export function createDeviceQaSampleCoverage({metric,runId,first,last}={}){
 if(!str(metric)||!str(runId)||!int(first)||!int(last)||last<first||!Number.isSafeInteger(last-first+1))throw Error('configuration');
 const expected=last-first+1;let cursor=null,valid=0,unknown=0,invalid=0,rejected=0,closed=false;
 function reject(){rejected=Math.min(Number.MAX_SAFE_INTEGER,rejected+1);return false;}
 function record(id,channel,seq,value){
  if(closed)return false;
  if(id!==runId||channel!==metric||!int(seq)||seq<first||seq>last||(cursor!==null&&seq<=cursor))return reject();
  cursor=seq;
  if(value===null)unknown++;
  else if(typeof value==='number'&&Number.isFinite(value)&&value>=0)valid++;
  else invalid++;
  return true;
 }
 function snapshot(){
  const received=valid+unknown+invalid,missing=expected-received;
  return Object.freeze({metric,runId,expected,received,valid,unknown,invalid,missing,rejected,coverage:valid/expected,closed,status:!closed?'collecting':missing||unknown||invalid||rejected?'incomplete':'complete',attested:false});
 }
 function close(){closed=true;return snapshot();}
 return Object.freeze({record,snapshot,close});
}
