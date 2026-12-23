// Final advisory visual cap guard. Never exceed current arbiter cap.
// Host must persist returned state per epoch and apply actual renderer limits.
export const MODULE_ID='astra_cap_transition_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=(x,a=0,b=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
export function guardVisualCap({epoch,frame,cap,fallback=false,previous=null,holdFrames=30,riseStep=2}={}){
 if(!int(epoch)||!int(frame)||!int(cap,0,100)||typeof fallback!=='boolean'||!int(holdFrames,1,10000)||!int(riseStep,1,100))throw new RangeError('configuration');
 if(previous!==null&&(!previous||!int(previous.epoch)||!int(previous.frame)||!int(previous.cap,0,100)||!int(previous.streak,0,10000)))throw new RangeError('previous state');
 const contiguous=previous!==null&&previous.epoch===epoch&&frame-previous.frame===1;
 let applied=0,streak=0,reason='reset';
 if(fallback)reason='fallback';
 else if(contiguous){
  if(cap<=previous.cap){applied=cap;reason=cap<previous.cap?'lower':'steady';}
  else {streak=Math.min(holdFrames,previous.streak+1);applied=streak>=holdFrames?Math.min(cap,previous.cap+riseStep):previous.cap;reason=applied>previous.cap?'rise':'hold';}
 }
 return Object.freeze({epoch,frame,cap:applied,streak,reason});
}
