// Final advisory visual cap guard. Never exceed current arbiter cap.
// Host must persist returned state per epoch and apply actual renderer limits.
export const MODULE_ID='astra_cap_transition_v1';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=(x,a=0,b=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
// Data-only records; ordinary objects, not a security sandbox for Proxy objects.
function record(o){if(o===null||typeof o!=='object'||(Object.getPrototypeOf(o)!==Object.prototype&&Object.getPrototypeOf(o)!==null))throw new RangeError('invalid record');return o;}
function own(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d){if(k in o)throw new RangeError('inherited field');return undefined;}if(!Object.hasOwn(d,'value'))throw new RangeError('accessor field');return d.value;}
function snapshot(o,keys){record(o);const out=Object.create(null);for(const k of keys)out[k]=own(o,k);return out;}
export function guardVisualCap(input={}){
 const {epoch,frame,cap,fallback=false,previous:rawPrevious=null,holdFrames=30,riseStep=2}=snapshot(input,['epoch','frame','cap','fallback','previous','holdFrames','riseStep']);
 const previous=rawPrevious===null?null:snapshot(rawPrevious,['epoch','frame','cap','streak','holdFrames','riseStep']);
 if(!int(epoch)||!int(frame)||!int(cap,0,100)||typeof fallback!=='boolean'||!int(holdFrames,1,10000)||!int(riseStep,1,100))throw new RangeError('configuration');
 if(previous!==null&&(!previous||!int(previous.epoch)||!int(previous.frame)||!int(previous.cap,0,100)||!int(previous.streak,0,10000)))throw new RangeError('previous state');
 const contiguous=previous!==null&&previous.epoch===epoch&&frame-previous.frame===1&&previous.holdFrames===holdFrames&&previous.riseStep===riseStep;
 let applied=0,streak=0,reason='reset';
 if(fallback)reason='fallback';
 else if(contiguous){
  if(cap<=previous.cap){applied=cap;reason=cap<previous.cap?'lower':'steady';}
  else {streak=Math.min(holdFrames,previous.streak+1);applied=streak>=holdFrames?Math.min(cap,previous.cap+riseStep):previous.cap;reason=applied>previous.cap?'rise':'hold';}
 }
 if(!int(applied,0,cap)){applied=0;streak=0;reason='invariant-fallback';}
 return Object.freeze({epoch,frame,cap:applied,streak,reason,holdFrames,riseStep});
}
