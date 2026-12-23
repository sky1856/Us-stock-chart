// Advisory hysteresis on ordered host-observed samples. No actuator.
export const MODULE_ID='astra_device_qa_performance_alert_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=x=>Number.isSafeInteger(x)&&x>=0;
export function createDeviceQaPerformanceAlert({enterMs=25,exitMs=18,badCount=3,goodCount=5}={}){
 if(!Number.isFinite(enterMs)||!Number.isFinite(exitMs)||exitMs<=0||enterMs<=exitMs||!int(badCount)||!int(goodCount)||badCount<1||goodCount<1)throw Error('configuration');
 let last=null,bad=0,good=0,active=false,known=false,alerts=0,unknown=0,gaps=0,rejected=0;
 const inc=x=>Math.min(Number.MAX_SAFE_INTEGER,x+1);
 function record(seq,ms){
  if(!int(seq)||(last!==null&&seq<=last)||!(ms===null||typeof ms==='number'&&Number.isFinite(ms)&&ms>0)){rejected=inc(rejected);bad=good=0;known=false;return false;}
  if(last!==null&&seq-last!==1){gaps=Math.min(Number.MAX_SAFE_INTEGER,gaps+seq-last-1);bad=good=0;}
  last=seq;
  if(ms===null){unknown=inc(unknown);bad=good=0;known=false;return true;}
  known=true;
  if(ms>=enterMs){bad=inc(bad);good=0;if(!active&&bad>=badCount){active=true;alerts=inc(alerts);}}
  else if(ms<=exitMs){good=inc(good);bad=0;if(active&&good>=goodCount)active=false;}
  else{bad=good=0;}
  return true;
 }
 function snapshot(){return Object.freeze({last,active,status:!known?'unknown':active?'alert':bad?'watch':'normal',alerts,unknown,gaps,rejected,bad,good,attested:false});}
 return Object.freeze({record,snapshot});
}
